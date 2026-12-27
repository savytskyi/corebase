// The JavaScript a business pastes into its own site to show the booking widget.
const knex = require('../db');
const {toId} = require('../../utils/authz');
const {NotFoundError} = require('../../utils/errors');
const {getEmberAddress} = require('../../utils/host_address');

async function generateEmbeddedScript(businessUrlHandle, widgetId) {
    const id = toId(businessUrlHandle);
    const business = (id && await knex('businesses').where({id}).first())
        || await knex('businesses').where({url_handle: businessUrlHandle}).first();
    if (!business) throw new NotFoundError();
    // widgetId is written into the returned JavaScript.
    if (typeof widgetId !== 'string' || !/^[A-Za-z][\w-]*$/.test(widgetId)) {
        widgetId = 'corebase_script';
    }

    const iframeUrl = `${getEmberAddress()}/customer/${business.url_handle}/home/bookings/create`;
    return `
  (() => {
    var customStyles = document.createElement('style');
    customStyles.appendChild(document.createTextNode(\`
    #corebase_container {
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      height: 100%;
      max-width: 100%;
      background-color: #f0f0ff;
      overflow: hidden;
      position: fixed;
      right: 0;
      top: 0;
      transition: width .25s;
      width: 0;
      z-index: 2147483647;
    }
    #corebase_container[data-open] { padding-left: 4px; }
    #corebase_container[data-resizing] { transition: none; }
    #corebase_resize {
      position: absolute;
      inset: 0 auto 0 0;
      width: 4px;
      background: #ccc;
      cursor: ew-resize;
      touch-action: none;
    }
    #corebase_closebtn {
      align-self: flex-end;
      white-space: nowrap;
      margin: 4px 8px;
      min-height: 36px;
      cursor: pointer;
    }
    #corebase_iframe {
      flex: 1;
      min-height: 0;
      display: block;
      width: 100%;
      border: 0;
    }
    .corebase_open_iframe_button {
      appearance: none;
      background-color: transparent;
      border: 2px solid #1A1A1A;
      border-radius: 15px;
      box-sizing: border-box;
      color: #3B3B3B;
      cursor: pointer;
      display: inline-block;
      font-family: Roobert,-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif,"Apple Color Emoji","Segoe UI Emoji","Segoe UI Symbol";
      font-size: 16px;
      font-weight: 600;
      line-height: normal;
      margin: 0;
      min-width: 0;
      outline: none;
      /*padding: 16px 24px;*/
      padding: 12px 16px;
      text-align: center;
      text-decoration: none;
      transition: all 300ms cubic-bezier(.23, 1, 0.32, 1);
      user-select: none;
      -webkit-user-select: none;
      touch-action: manipulation;
      will-change: transform;
    }
    /*
    .corebase_open_iframe_button:hover {
      color: #fff;
      background-color: #1A1A1A;
      box-shadow: rgba(0, 0, 0, 0.25) 0 8px 15px;
      transform: translateY(-2px);
    }
    */

    .corebase_open_iframe_button:active {
      box-shadow: none;
      transform: translateY(0);
    }
    .corebase_open_iframe_button:disabled {
      pointer-events: none;
    }
    \`
    ));
    document.body.appendChild(customStyles);
    const scriptContainer = document.getElementById("${widgetId}");
    if (!scriptContainer) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'corebase_open_iframe_button';
    button.id = 'corebase_button';
    button.textContent = 'Book Online Now';
    button.setAttribute('aria-controls', 'corebase_container');
    button.setAttribute('aria-expanded', 'false');

    const panel = document.createElement('div');
    panel.id = 'corebase_container';
    panel.inert = true;
    scriptContainer.after(button, panel);

    const handle = document.createElement('div');
    handle.id = 'corebase_resize';
    const close = document.createElement('button');
    close.id = 'corebase_closebtn';
    close.type = 'button';
    close.textContent = 'Close The Widget';
    const iframe = document.createElement('iframe');
    iframe.id = 'corebase_iframe';
    iframe.title = 'Book an appointment';
    iframe.src = ${JSON.stringify(iframeUrl)};
    iframe.loading = 'lazy';
    panel.append(handle, close, iframe);

    button.addEventListener('click', () => {
      panel.inert = false;
      panel.dataset.open = '';
      panel.style.width = '500px';
      button.setAttribute('aria-expanded', 'true');
      close.focus({preventScroll: true});
    });
    close.addEventListener('click', () => {
      panel.inert = true;
      delete panel.dataset.open;
      panel.style.width = '0';
      button.setAttribute('aria-expanded', 'false');
      button.focus({preventScroll: true});
    });
    handle.addEventListener('pointerdown', (event) => {
      handle.setPointerCapture(event.pointerId);
      panel.dataset.resizing = '';
    });
    handle.addEventListener('pointermove', (event) => {
      if (!handle.hasPointerCapture(event.pointerId)) return;
      const available = document.documentElement.clientWidth;
      const width = panel.getBoundingClientRect().right - event.clientX;
      panel.style.width = Math.min(available, Math.max(Math.min(320, available), width)) + 'px';
    });
    handle.addEventListener('lostpointercapture', () => { delete panel.dataset.resizing; });
  })();
`;
}

module.exports = {generateEmbeddedScript};
