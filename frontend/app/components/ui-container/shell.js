import Component from '@glimmer/component';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';

const mobileQuery = '(max-width: 767.98px)';

export default class WorkspaceShell extends Component {
  @tracked compact = false;
  @tracked menuOpen = false;
  element = null;

  @action
  listen(element) {
    this.element = element;
    document.addEventListener('click', this.dismiss);
    document.addEventListener('keydown', this.handleEscape);
  }

  @action
  unlisten() {
    document.removeEventListener('click', this.dismiss);
    document.removeEventListener('keydown', this.handleEscape);
    this.element = null;
  }

  @action
  toggleCompact() {
    this.compact = !this.compact;
  }

  @action
  toggleMenu() {
    this.menuOpen = !this.menuOpen;
  }

  @action
  handleEscape(event) {
    if (
      event.key === 'Escape' &&
      this.menuOpen &&
      matchMedia(mobileQuery).matches
    ) {
      this.menuOpen = false;
      this.element
        .querySelector('[data-corebase-navigation-toggle="mobile"]')
        .focus();
    }
  }

  @action
  dismiss(event) {
    const target = event.target;
    if (matchMedia(mobileQuery).matches) {
      const clickedInsideMenu = event
        .composedPath()
        .some(
          (element) =>
            element instanceof Element && element.matches('.workspace-nav'),
        );
      if (
        this.menuOpen &&
        (!clickedInsideMenu || target.closest('.workspace-nav a'))
      ) {
        this.menuOpen = false;
      }
    } else if (this.compact && target.closest('.workspace-main')) {
      const openGroups = this.element.querySelectorAll(
        '.workspace-nav .collapse.show',
      );
      if (openGroups.length) {
        for (const group of openGroups) {
          window.bootstrap.Collapse.getOrCreateInstance(group, {
            toggle: false,
          }).hide();
        }
      } else {
        this.compact = false;
      }
    }
  }
}
