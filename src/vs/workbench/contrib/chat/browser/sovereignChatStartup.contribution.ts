/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { addDisposableListener } from '../../../../base/browser/dom.js';
import './media/sovereignDocking.css';
import { mainWindow } from '../../../../base/browser/window.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { localize, localize2 } from '../../../../nls.js';
import { Action2, MenuId, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { ICommandService, CommandsRegistry } from '../../../../platform/commands/common/commands.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { IQuickInputService } from '../../../../platform/quickinput/common/quickInput.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { onUnexpectedError } from '../../../../base/common/errors.js';
import { Disposable, DisposableStore } from '../../../../base/common/lifecycle.js';
import { Registry } from '../../../../platform/registry/common/platform.js';
import { IWorkspaceTrustManagementService } from '../../../../platform/workspace/common/workspaceTrust.js';
import { registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { Extensions as ViewExtensions, IViewDescriptorService, IViewsRegistry, ViewContainerLocation } from '../../../common/views.js';
import { IWorkbenchLayoutService, Parts, Position } from '../../../services/layout/browser/layoutService.js';
import { IExtensionService } from '../../../services/extensions/common/extensions.js';
import { IViewsService } from '../../../services/views/common/viewsService.js';

const kiloView = 'kilo-code.SidebarProvider';

const filesContainer = 'workbench.view.explorer';
const fileTree = 'workbench.explorer.fileView';
type FilesDock = 'below' | 'above' | 'left' | 'right';
type DockPanel = 'files' | 'chat';
const dockPositions: readonly FilesDock[] = ['left', 'right', 'above', 'below'];
const layoutKey = 'sovereign.layout.initialized';
const editorModeKey = 'sovereign.layout.editorMode';

async function arrange(
	extensions: IExtensionService,
	descriptors: IViewDescriptorService,
	views: IViewsService,
	layout: IWorkbenchLayoutService,
	commands: ICommandService,
	dock: FilesDock,
	focusFiles = false,
): Promise<boolean> {
	await extensions.whenInstalledExtensionsRegistered();
	const chat = descriptors.getDefaultContainerById(kiloView);
	const files = descriptors.getViewContainerById(filesContainer);
	if (!chat || !files) {
		return false;
	}
	const activeFilesPanel = views.isViewContainerVisible(files.id) && descriptors.getViewContainerLocation(files) === ViewContainerLocation.Panel;
	const filesInPanel = dock === 'below' || dock === 'above';
	const sidebarPosition = dock === 'right' ? Position.RIGHT : Position.LEFT;
	if (layout.getSideBarPosition() !== sidebarPosition) {
		await commands.executeCommand('workbench.action.toggleSidebarPosition');
	}
	layout.setPartHidden(false, Parts.EDITOR_PART);
	const chatLocation = filesInPanel ? ViewContainerLocation.Sidebar : ViewContainerLocation.AuxiliaryBar;
	const filesLocation = filesInPanel ? ViewContainerLocation.Panel : ViewContainerLocation.Sidebar;
	if (descriptors.getViewContainerLocation(chat) !== chatLocation) {
		descriptors.moveViewContainerToLocation(chat, chatLocation, undefined, 'sovereign.layout');
	}
	if (descriptors.getViewContainerLocation(files) !== filesLocation) {
		descriptors.moveViewContainerToLocation(files, filesLocation, undefined, 'sovereign.layout');
	}
	descriptors.getViewContainerModel(chat).setVisible(kiloView, true);
	descriptors.getViewContainerModel(files).setVisible(fileTree, true);
	if (filesInPanel) {
		layout.setPanelPosition(dock === 'above' ? Position.TOP : Position.BOTTOM);
		layout.setPanelAlignment('center');
		layout.setPartHidden(true, Parts.AUXILIARYBAR_PART);
	} else if (activeFilesPanel) {
		layout.setPartHidden(true, Parts.PANEL_PART);
	}
	await views.openViewContainer(chat.id, false);
	await views.openView(kiloView, false);
	await views.openViewContainer(files.id, false);
	await views.openView(fileTree, focusFiles);
	if (filesInPanel) {
		const width = layout.getContainer(mainWindow).clientWidth;
		const height = layout.getContainer(mainWindow).clientHeight;
		layout.setSize(Parts.SIDEBAR_PART, { ...layout.getSize(Parts.SIDEBAR_PART), width: Math.round(width * 0.49) });
		layout.setSize(Parts.PANEL_PART, { ...layout.getSize(Parts.PANEL_PART), height: Math.round(height * 0.32) });
	} else {
		const width = layout.getContainer(mainWindow).clientWidth;
		layout.setSize(Parts.SIDEBAR_PART, { ...layout.getSize(Parts.SIDEBAR_PART), width: Math.min(320, Math.round(width * 0.24)) });
	}
	return true;
}

async function dockChat(
	descriptors: IViewDescriptorService,
	views: IViewsService,
	layout: IWorkbenchLayoutService,
	commands: ICommandService,
	dock: FilesDock,
): Promise<void> {
	const chat = descriptors.getViewContainerByViewId(kiloView);
	const files = descriptors.getViewContainerById(filesContainer);
	if (!chat || !files) {
		return;
	}
	const horizontal = dock === 'left' || dock === 'right';
	const sidebarPosition = dock === 'right' ? Position.RIGHT : Position.LEFT;
	const filesVisible = views.isViewContainerVisible(files.id);
	if (layout.getSideBarPosition() !== sidebarPosition) {
		await commands.executeCommand('workbench.action.toggleSidebarPosition');
	}
	const destination = horizontal ? ViewContainerLocation.Sidebar : ViewContainerLocation.Panel;
	const filesDestination = horizontal ? ViewContainerLocation.Panel : ViewContainerLocation.Sidebar;
	if (descriptors.getViewContainerLocation(files) === destination) {
		descriptors.moveViewContainerToLocation(files, filesDestination, undefined, 'sovereign.docking');
	}
	if (descriptors.getViewContainerLocation(chat) !== destination) {
		descriptors.moveViewContainerToLocation(chat, destination, undefined, 'sovereign.docking');
	}
	if (destination === ViewContainerLocation.Panel || descriptors.getViewContainerLocation(files) === ViewContainerLocation.Panel) {
		layout.setPanelPosition(dock === 'above' ? Position.TOP : Position.BOTTOM);
		layout.setPanelAlignment('center');
	}
	descriptors.getViewContainerModel(chat).setVisible(kiloView, true);
	await views.openView(kiloView, false);
	if (filesVisible) {
		await views.openViewContainer(files.id, false);
	}
}

CommandsRegistry.registerCommand('workbench.action.dockSovereignPanel', async (accessor, panel: DockPanel, dock?: FilesDock) => {
	const extensions = accessor.get(IExtensionService);
	const layout = accessor.get(IWorkbenchLayoutService);
	const descriptors = accessor.get(IViewDescriptorService);
	const views = accessor.get(IViewsService);
	const commands = accessor.get(ICommandService);
	const quickInput = accessor.get(IQuickInputService);
	const storage = accessor.get(IStorageService);
	if (panel !== 'files' && panel !== 'chat') {
		return;
	}
	const position = dock ?? (await quickInput.pick(dockPositions.map(id => ({ id, label: dockLabel(id) })), {
		placeHolder: panel === 'files' ? localize('moveFiles', "Move Files") : localize('moveChat', "Move Sovereign Chat"),
	}))?.id;
	if (!position || !dockPositions.includes(position)) {
		return;
	}
	if (panel === 'files') {
		storage.remove(editorModeKey, StorageScope.WORKSPACE);
		await arrange(extensions, descriptors, views, layout, commands, position, true);
	} else {
		await dockChat(descriptors, views, layout, commands, position);
	}
});

function dockLabel(position: FilesDock): string {
	switch (position) {
		case 'left': return localize('dockLeft', "Dock left");
		case 'right': return localize('dockRight', "Dock right");
		case 'above': return localize('dockAbove', "Dock above editor");
		case 'below': return localize('dockBelow', "Dock below editor");
	}
}

function installDockHandle(
	host: HTMLElement,
	container: HTMLElement,
	panel: DockPanel,
	commands: ICommandService,
): DisposableStore {
	const store = new DisposableStore();
	const drag = store.add(new DisposableStore());
	const button = mainWindow.document.createElement('button');
	button.type = 'button';
	button.className = 'sovereign-dock-handle';
	button.dataset.panel = panel;
	button.textContent = '⠿';
	const name = panel === 'files' ? localize('dockFilesHandle', "Move Files panel") : localize('dockChatHandle', "Move Chat panel");
	button.setAttribute('aria-label', name);
	button.title = name;
	host.classList.add('sovereign-dock-host');
	host.prepend(button);
	store.add({ dispose: () => {
		button.remove();
		host.classList.remove('sovereign-dock-host');
	} });
	let handled = false;
	store.add(addDisposableListener(button, 'click', event => {
		if (event.detail === 0) {
			void commands.executeCommand('workbench.action.dockSovereignPanel', panel).catch(onUnexpectedError);
		}
	}));
	store.add(addDisposableListener(button, 'dragstart', event => {
		event.preventDefault();
		event.stopPropagation();
	}));
	store.add(addDisposableListener(button, 'pointerdown', event => {
		if (event.button !== 0 || !event.isPrimary) {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		button.focus();
		drag.clear();
		handled = false;
		const startX = event.clientX;
		const startY = event.clientY;
		const pointer = event.pointerId;
		const overlay = mainWindow.document.createElement('div');
		overlay.className = 'sovereign-dock-overlay preparing';
		overlay.setAttribute('aria-hidden', 'true');
		const zones = new Map<HTMLElement, FilesDock>();
		for (const position of dockPositions) {
			const target = mainWindow.document.createElement('div');
			target.className = 'sovereign-dock-zone';
			target.dataset.dock = position;
			target.textContent = dockLabel(position);
			overlay.append(target);
			zones.set(target, position);
		}
		drag.add({ dispose: () => overlay.remove() });
		container.append(overlay);
		const finish = () => drag.clear();
		const targetAt = (x: number, y: number) => {
			const target = mainWindow.document.elementFromPoint(x, y);
			return target instanceof mainWindow.HTMLElement && zones.has(target) ? target : undefined;
		};
		drag.add(addDisposableListener(mainWindow, 'pointermove', move => {
			if (move.pointerId !== pointer) {
				return;
			}
			if (move.buttons === 0) {
				finish();
				return;
			}
			if (!handled && Math.hypot(move.clientX - startX, move.clientY - startY) < 6) {
				return;
			}
			if (!handled) {
				handled = true;
				overlay.classList.remove('preparing');
			}
			const active = targetAt(move.clientX, move.clientY);
			zones.forEach((_, zone) => zone.classList.toggle('active', zone === active));
		}));
		drag.add(addDisposableListener(mainWindow, 'pointerup', up => {
			if (up.pointerId !== pointer) {
				return;
			}
			const target = handled ? targetAt(up.clientX, up.clientY) : undefined;
			const position = target ? zones.get(target) : undefined;
			const click = !handled;
			finish();
			if (position || click) {
				void commands.executeCommand('workbench.action.dockSovereignPanel', panel, position).catch(onUnexpectedError);
			}
		}));
		drag.add(addDisposableListener(mainWindow, 'pointercancel', finish));
		drag.add(addDisposableListener(mainWindow.document, 'visibilitychange', () => {
			if (mainWindow.document.hidden) {
				finish();
			}
		}));
		drag.add(addDisposableListener(mainWindow, 'keydown', key => {
			if (key.key === 'Escape') {
				handled = true;
				finish();
				key.preventDefault();
				key.stopPropagation();
			}
		}, true));
	}));
	return store;
}

const reviewParts = [Parts.SIDEBAR_PART, Parts.AUXILIARYBAR_PART, Parts.PANEL_PART] as const;
let reviewVisibility: { panes: readonly boolean[]; editor: boolean } | undefined;

CommandsRegistry.registerCommand('workbench.action.toggleSovereignReviewFocus', accessor => {
	const layout = accessor.get(IWorkbenchLayoutService);
	if (reviewVisibility) {
		const previous = reviewVisibility;
		reviewVisibility = undefined;
		reviewParts.forEach((part, index) => layout.setPartHidden(!previous.panes[index], part));
		if (!previous.editor) {
			layout.setSovereignEditorHidden?.(true);
		}
		return;
	}
	reviewVisibility = { panes: reviewParts.map(part => layout.isVisible(part)), editor: layout.isVisible(Parts.EDITOR_PART, mainWindow) };
	layout.setPartHidden(false, Parts.EDITOR_PART);
	reviewParts.forEach(part => layout.setPartHidden(true, part));
});

registerAction2(class extends Action2 {
	constructor() {
		super({
			id: 'workbench.action.sovereignLayout',
			title: localize2('sovereignLayout', "Sovereign Layout"),
			icon: Codicon.layout,
			f1: true,
			menu: { id: MenuId.LayoutControlMenu, group: '0_sovereign', order: 1 },
		});
	}

	async run(accessor: ServicesAccessor): Promise<void> {
		const extensions = accessor.get(IExtensionService);
		const descriptors = accessor.get(IViewDescriptorService);
		const views = accessor.get(IViewsService);
		const layout = accessor.get(IWorkbenchLayoutService);
		const commands = accessor.get(ICommandService);
		const input = accessor.get(IQuickInputService);
		const storage = accessor.get(IStorageService);
		const files = descriptors.getViewContainerById(filesContainer);
		const editorVisible = layout.isVisible(Parts.EDITOR_PART, mainWindow);
		const pick = await input.pick<{ id: FilesDock | 'chat' | 'files' | 'editor' | 'editorOnly' | 'empty' | 'review'; label: string }>([
			{ id: 'below', label: localize('filesBelow', "Dock Files Below Editor") },
			{ id: 'left', label: localize('filesLeft', "Dock Files Left") },
			{ id: 'right', label: localize('filesRight', "Dock Files Right") },
			{ id: 'above', label: localize('filesAbove', "Dock Files Above Editor") },
			{ id: 'chat', label: views.isViewVisible(kiloView) ? localize('hideChat', "Hide Chat") : localize('showChat', "Show Chat") },
			{ id: 'files', label: views.isViewContainerVisible(filesContainer) ? localize('hideFiles', "Hide Files") : localize('showFiles', "Show Files") },
			{ id: 'editor', label: editorVisible ? localize('hideEditor', "Hide Editor") : localize('showEditor', "Show Editor") },
			{ id: 'editorOnly', label: localize('editorOnly', "Editor Only") },
			{ id: 'review', label: reviewVisibility ? localize('restoreReview', "Return from Review") : localize('focusEditor', "Expand Editor for Review") },
			{ id: 'empty', label: localize('emptyLayout', "Hide All Panels") },
		], { placeHolder: localize('sovereignLayoutPick', "Arrange Sovereign workspace panels") });
		switch (pick?.id) {
			case 'below':
			case 'above':
			case 'right':
			case 'left':
				storage.remove(editorModeKey, StorageScope.WORKSPACE);
				await arrange(extensions, descriptors, views, layout, commands, pick.id, true);
				break;
			case 'chat':
				await commands.executeCommand('workbench.action.toggleSovereignAgent');
				break;
			case 'files':
				if (files) {
					if (views.isViewContainerVisible(files.id)) {
						views.closeViewContainer(files.id);
					} else {
						await views.openViewContainer(files.id, true);
					}
				}
				break;
			case 'editor':
				if (editorVisible) {
					storage.store(editorModeKey, 'hidden', StorageScope.WORKSPACE, StorageTarget.MACHINE);
				} else {
					storage.remove(editorModeKey, StorageScope.WORKSPACE);
				}
				layout.setSovereignEditorHidden?.(editorVisible);
				break;
			case 'review':
				await commands.executeCommand('workbench.action.toggleSovereignReviewFocus');
				break;
			case 'editorOnly':
			case 'empty':
				layout.setPartHidden(false, Parts.EDITOR_PART);
				layout.setPartHidden(true, Parts.SIDEBAR_PART);
				layout.setPartHidden(true, Parts.AUXILIARYBAR_PART);
				layout.setPartHidden(true, Parts.PANEL_PART);
				if (pick.id === 'empty') {
					storage.store(editorModeKey, 'empty', StorageScope.WORKSPACE, StorageTarget.MACHINE);
					layout.setSovereignEditorHidden?.(true);
				} else {
					storage.remove(editorModeKey, StorageScope.WORKSPACE);
				}
				break;
		}
	}
});

async function openSovereignAgent(extensions: IExtensionService, views: IViewsService): Promise<void> {
	await extensions.whenInstalledExtensionsRegistered();
	await views.openView(kiloView, true);
}

CommandsRegistry.registerCommand('workbench.action.openSovereignAgent', accessor => openSovereignAgent(
	accessor.get(IExtensionService),
	accessor.get(IViewsService),
));

CommandsRegistry.registerCommand('workbench.action.toggleSovereignAgent', accessor => {
	const views = accessor.get(IViewsService);
	if (views.isViewVisible(kiloView)) {
		views.closeView(kiloView);
		return;
	}
	return openSovereignAgent(accessor.get(IExtensionService), views);
});

class SovereignChatStartup extends Disposable {
	private opened = false;
	private opening = false;

	constructor(
		@IExtensionService extensions: IExtensionService,
		@IViewDescriptorService descriptors: IViewDescriptorService,
		@IViewsService views: IViewsService,
		@IWorkbenchLayoutService layout: IWorkbenchLayoutService,
		@IWorkspaceTrustManagementService trust: IWorkspaceTrustManagementService,
		@ICommandService commands: ICommandService,
		@IStorageService storage: IStorageService,
	) {
		super();
		const chrome = this._register(new DisposableStore());
		const workbench = layout.getContainer(mainWindow);
		workbench.classList.add('sovereign-workbench');
		chrome.add({ dispose: () => workbench.classList.remove('sovereign-workbench') });
		const titleBar = layout.getContainer(mainWindow, Parts.TITLEBAR_PART);
		const brandHost = titleBar?.querySelector('.titlebar-left');
		if (brandHost) {
			const wordmark = mainWindow.document.createElement('span');
			wordmark.className = 'sovereign-title-wordmark';
			wordmark.textContent = 'Sovereign IDE';
			brandHost.append(wordmark);
			chrome.add({ dispose: () => wordmark.remove() });
		}
		const layoutHost = titleBar?.querySelector('.titlebar-right');
		if (layoutHost) {
			const button = mainWindow.document.createElement('button');
			button.type = 'button';
			button.className = 'sovereign-layout-button';
			button.textContent = localize('sovereignLayoutButton', "Layout");
			button.title = localize('sovereignLayoutButtonTitle', "Arrange Sovereign workspace panels");
			layoutHost.prepend(button);
			chrome.add(addDisposableListener(button, 'click', () => {
				void commands.executeCommand('workbench.action.sovereignLayout').catch(onUnexpectedError);
			}));
			chrome.add({ dispose: () => button.remove() });
		}
		const handles = new Map<DockPanel, { host: HTMLElement; store: DisposableStore }>();
		this._register({ dispose: () => handles.forEach(handle => handle.store.dispose()) });
		const partFor = (location: ViewContainerLocation | null) =>
			location === ViewContainerLocation.Sidebar ? Parts.SIDEBAR_PART :
				location === ViewContainerLocation.AuxiliaryBar ? Parts.AUXILIARYBAR_PART :
					location === ViewContainerLocation.Panel ? Parts.PANEL_PART : undefined;
		const renderHandles = () => {
			for (const panel of ['files', 'chat'] as const) {
				const container = panel === 'files' ? descriptors.getViewContainerById(filesContainer) : descriptors.getViewContainerByViewId(kiloView);
				const visible = panel === 'files' ? views.isViewContainerVisible(filesContainer) : views.isViewVisible(kiloView);
				const part = container ? partFor(descriptors.getViewContainerLocation(container)) : undefined;
				const host = part && (visible || (panel === 'files' && part === Parts.PANEL_PART && layout.isVisible(Parts.PANEL_PART))) ? layout.getContainer(mainWindow, part)?.querySelector<HTMLElement>(':scope > .title') : undefined;
				const previous = handles.get(panel);
				if (previous?.host === host) {
					continue;
				}
				previous?.store.dispose();
				handles.delete(panel);
				if (host) {
					handles.set(panel, { host, store: installDockHandle(host, layout.getContainer(mainWindow), panel, commands) });
				}
			}
		};
		const refreshHandles = () => mainWindow.requestAnimationFrame(() => {
			if (!this._store.isDisposed) {
				renderHandles();
			}
		});
		this._register(views.onDidChangeViewVisibility(refreshHandles));
		this._register(layout.onDidChangePartVisibility(event => {
			refreshHandles();
			if (this.opened && !reviewVisibility && event.partId === Parts.EDITOR_PART && event.visible) {
				storage.remove(editorModeKey, StorageScope.WORKSPACE);
			}
		}));
		void extensions.whenInstalledExtensionsRegistered().then(refreshHandles, onUnexpectedError);
		const open = async () => {
			await extensions.whenInstalledExtensionsRegistered();
			if (this._store.isDisposed || this.opened || this.opening || !trust.isWorkspaceTrusted()) {
				return;
			}
			this.opening = true;
			try {
				if (storage.getBoolean(layoutKey, StorageScope.WORKSPACE)) {
					const editorMode = storage.get(editorModeKey, StorageScope.WORKSPACE);
					if (editorMode === 'empty') {
						reviewParts.forEach(part => layout.setPartHidden(true, part));
					}
					if (editorMode === 'empty' || editorMode === 'hidden') {
						layout.setSovereignEditorHidden?.(true);
					}
					const agentContainer = descriptors.getViewContainerByViewId(kiloView);
					const agentPart = agentContainer && partFor(descriptors.getViewContainerLocation(agentContainer));
					if (agentPart && layout.isVisible(agentPart) && !views.isViewVisible(kiloView)) {
						await views.openView(kiloView, false);
					}
					this.opened = true;
					return;
				}
				this.opened = await arrange(extensions, descriptors, views, layout, commands, 'below');
				if (this.opened) {
					storage.store(layoutKey, true, StorageScope.WORKSPACE, StorageTarget.MACHINE);
				}
			} finally {
				this.opening = false;
				refreshHandles();
			}
		};
		const schedule = () => { void open().catch(onUnexpectedError); };
		this._register(trust.onDidChangeTrust(trusted => {
			if (trusted) {
				schedule();
			}
		}));
		this._register(Registry.as<IViewsRegistry>(ViewExtensions.ViewsRegistry).onViewsRegistered(entries => {
			if (entries.some(entry => entry.views.some(view => view.id === kiloView))) {
				schedule();
			}
		}));
		void trust.workspaceTrustInitialized.then(schedule, onUnexpectedError);
	}
}

registerWorkbenchContribution2('sovereign.startupChat', SovereignChatStartup, WorkbenchPhase.AfterRestored);
