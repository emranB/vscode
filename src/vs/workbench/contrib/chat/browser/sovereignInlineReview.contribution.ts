/*---------------------------------------------------------------------------------------------
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { addDisposableListener } from '../../../../base/browser/dom.js';
import { Disposable, DisposableStore, MutableDisposable, toDisposable } from '../../../../base/common/lifecycle.js';
import { URI, UriComponents } from '../../../../base/common/uri.js';
import { ICodeEditor } from '../../../../editor/browser/editorBrowser.js';
import { ICodeEditorService } from '../../../../editor/browser/services/codeEditorService.js';
import { EditorOption } from '../../../../editor/common/config/editorOptions.js';
import { Range } from '../../../../editor/common/core/range.js';
import { IModelDeltaDecoration } from '../../../../editor/common/model.js';
import { localize } from '../../../../nls.js';
import { CommandsRegistry, ICommandService } from '../../../../platform/commands/common/commands.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import './media/sovereignInlineReview.css';

interface InlineReviewHunk {
	line: number;
	removed: string[];
	added: string[];
}

interface InlineReviewFile {
	resource: UriComponents;
	file: string;
	hunks: InlineReviewHunk[];
}

class SovereignInlineReview extends Disposable {
	private readonly turns = new Map<string, InlineReviewFile[]>();
	private readonly editors = new Map<ICodeEditor, { store: DisposableStore; render: MutableDisposable<DisposableStore> }>();

	constructor(
		@ICodeEditorService private readonly codeEditors: ICodeEditorService,
		@ICommandService private readonly commands: ICommandService,
		@INotificationService private readonly notifications: INotificationService,
	) {
		super();
		this._register(CommandsRegistry.registerCommand('_sovereign.inlineReview.set', (_accessor, turn: string, files: InlineReviewFile[]) => {
			if (typeof turn !== 'string' || !Array.isArray(files)) {
				return;
			}
			this.turns.delete(turn);
			if (files.length) {
				this.turns.set(turn, files);
			}
			for (const editor of this.editors.keys()) {
				this.render(editor);
			}
			return files.length > 0;
		}));
		this._register(codeEditors.onCodeEditorAdd(editor => this.watch(editor)));
		this._register(codeEditors.onCodeEditorRemove(editor => this.remove(editor)));
		this._register(toDisposable(() => {
			for (const editor of this.editors.keys()) {
				this.remove(editor);
			}
			this.turns.clear();
		}));
		for (const editor of this.codeEditors.listCodeEditors()) {
			this.watch(editor);
		}
	}

	private watch(editor: ICodeEditor): void {
		const store = new DisposableStore();
		const render = store.add(new MutableDisposable<DisposableStore>());
		this.editors.set(editor, { store, render });
		store.add(editor.onDidChangeModel(() => this.render(editor)));
		store.add(editor.onDidChangeModelContent(() => this.render(editor)));
		this.render(editor);
	}

	private remove(editor: ICodeEditor): void {
		this.editors.get(editor)?.store.dispose();
		this.editors.delete(editor);
	}

	private render(editor: ICodeEditor): void {
		const registration = this.editors.get(editor);
		if (!registration) {
			return;
		}
		registration.render.clear();
		const model = editor.getModel();
		const container = editor.getDomNode();
		if (!model || model.uri.scheme !== 'file' || !container || this.codeEditors.listDiffEditors().some(diff => diff.getModifiedEditor() === editor || diff.getOriginalEditor() === editor)) {
			return;
		}
		const resource = model.uri.toString();
		const match = [...this.turns].reverse().find(([, files]) => files.some(file => URI.revive(file.resource).toString() === resource));
		const file = match?.[1].find(item => URI.revive(item.resource).toString() === resource);
		if (!match || !file) {
			return;
		}

		const hunks = file.hunks.filter(hunk => hunk.line > 0 && hunk.line <= model.getLineCount() + 1 &&
			hunk.added.every((text, index) => hunk.line + index <= model.getLineCount() && model.getLineContent(hunk.line + index) === text));
		if (!hunks.length) {
			return;
		}

		const active = new DisposableStore();
		registration.render.value = active;
		const decorations: IModelDeltaDecoration[] = [];
		const zones: string[] = [];
		const doc = container.ownerDocument;
		editor.changeViewZones(accessor => {
			for (const [index, hunk] of hunks.entries()) {
				for (let offset = 0; offset < hunk.added.length; offset++) {
					const line = hunk.line + offset;
					decorations.push({ range: new Range(line, 1, line, 1), options: { description: 'sovereign-review-addition', isWholeLine: true, className: 'sovereign-review-addition' } });
				}
				if (!hunk.removed.length && index !== 0) {
					continue;
				}
				const block = doc.createElement('div');
				block.className = 'sovereign-inline-review';
				editor.applyFontInfo(block);
				if (index === 0) {
					const toolbar = doc.createElement('div');
					toolbar.className = 'sovereign-inline-review-actions';
					toolbar.setAttribute('aria-label', localize('sovereignInlineReview.actions', "Review changes in this file"));
					for (const [label, target] of [[localize('sovereignInlineReview.keep', "Keep File"), file.file], [localize('sovereignInlineReview.keepAll', "Keep All"), undefined]] as const) {
						const button = doc.createElement('button');
						button.type = 'button';
						button.textContent = label;
						active.add(addDisposableListener(button, 'click', async () => {
							for (const action of toolbar.querySelectorAll('button')) {
								action.disabled = true;
							}
							try {
								await this.commands.executeCommand('kilo-code.new.keepInlineReview', match[0], target);
							} catch (error) {
								this.notifications.error(error instanceof Error ? error.message : String(error));
								for (const action of toolbar.querySelectorAll('button')) {
									action.disabled = false;
								}
							}
						}));
						toolbar.append(button);
					}
					block.append(toolbar);
				}
				for (const text of hunk.removed) {
					const line = doc.createElement('div');
					line.className = 'sovereign-review-deletion';
					line.textContent = text || '\u00a0';
					block.append(line);
				}
				zones.push(accessor.addZone({
					afterLineNumber: hunk.line - 1,
					heightInPx: (hunk.removed.length + (index === 0 ? 2 : 0)) * editor.getOption(EditorOption.lineHeight),
					domNode: block,
				}));
			}
		});
		const added = editor.createDecorationsCollection(decorations);
		active.add(toDisposable(() => {
			added.clear();
			editor.changeViewZones(accessor => zones.forEach(zone => accessor.removeZone(zone)));
		}));
	}
}

registerWorkbenchContribution2('workbench.contrib.sovereignInlineReview', SovereignInlineReview, WorkbenchPhase.BlockRestore);
