import { helper } from '@ember/component/helper';
import { htmlSafe } from '@ember/template';

// Colours, sizes and the like: nothing that could end the declaration.
const SAFE_VALUE = /^[#%.,() \w-]+$/;

// Builds the value of a style attribute: style={{css color=@brandColor}}.
export function css(_, declarations) {
  const style = Object.entries(declarations)
    .filter(([, value]) => SAFE_VALUE.test(value ?? ''))
    .map(([property, value]) => `${property}: ${value};`)
    .join(' ');
  return htmlSafe(style);
}

export default helper(css);
