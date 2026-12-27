import Controller from '@ember/controller';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import apiUrl from 'frontend/utils/api-url';

export default class WebWidgetController extends Controller {
  @tracked showCopiedText = false;

  get widgetUrl() {
    return apiUrl(`/businesses/${this.model.business.id}/script.js`);
  }

  // Loads the widget right after the place where the snippet was pasted.
  get widgetCode() {
    const script =
      '!function(t){var e=document.getElementsByTagName("script");e=e[e.length-1];' +
      'let s=`corebase_script_${(Math.random()+1).toString(36).substring(7)}`;' +
      'var r=t.createElement("SCRIPT");r.setAttribute("charset","utf-8"),r.type="text/javascript",' +
      `r.async=!0,r.id=s,r.src=\`${this.widgetUrl}?widget_id=\${s}\`,` +
      'e.parentNode.insertBefore(r,e.nextSibling)}(document);';
    return `<script type="text/javascript">${script}</script>`;
  }

  @action
  showSample(element) {
    const script = document.createElement('script');
    script.id = 'corebase_script';
    script.src = this.widgetUrl;
    element.append(script);
  }

  @action
  copyPubUrl() {
    navigator.clipboard.writeText(this.widgetCode);
    this.showCopiedText = true;
    setTimeout(() => (this.showCopiedText = false), 2000);
  }
}
