/*---------------------------------------------------------------------------------------------
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { onUnexpectedError } from '../../../../base/common/errors.js';
import { registerWorkbenchContribution2, WorkbenchPhase } from '../../../common/contributions.js';
import { IViewDescriptorService, ViewContainerLocation } from '../../../common/views.js';
import { IWorkbenchLayoutService, Position } from '../../../services/layout/browser/layoutService.js';
import { IExtensionService } from '../../../services/extensions/common/extensions.js';
import { IViewsService } from '../../../services/views/common/viewsService.js';

const kiloView = 'kilo-code.SidebarProvider';

class SovereignChatStartup {
	constructor(
		@IExtensionService extensions: IExtensionService,
		@IViewDescriptorService descriptors: IViewDescriptorService,
		@IViewsService views: IViewsService,
		@IWorkbenchLayoutService layout: IWorkbenchLayoutService,
	) {
		void extensions.whenInstalledExtensionsRegistered().then(async () => {
			const container = descriptors.getDefaultContainerById(kiloView);
			const view = descriptors.getViewDescriptorById(kiloView);
			if (!container || !view) {
				return;
			}

			if (descriptors.getViewContainerByViewId(kiloView) !== container) {
				descriptors.moveViewsToContainer([view], container, undefined, 'sovereign.startupChat');
			}
			const right = layout.getSideBarPosition() === Position.RIGHT ? ViewContainerLocation.Sidebar : ViewContainerLocation.AuxiliaryBar;
			if (descriptors.getViewContainerLocation(container) !== right) {
				descriptors.moveViewContainerToLocation(container, right, undefined, 'sovereign.startupChat');
			}
			descriptors.getViewContainerModel(container).setVisible(kiloView, true);
			await views.openView(kiloView, false);
		}).catch(onUnexpectedError);
	}
}

registerWorkbenchContribution2('sovereign.startupChat', SovereignChatStartup, WorkbenchPhase.AfterRestored);
