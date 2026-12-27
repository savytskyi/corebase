import { helper } from '@ember/component/helper';

export default helper(function initials([name]) {
  const words = name?.trim().split(/\s+/) ?? [];
  return words
    .slice(0, 2)
    .map((word) => [...word][0])
    .join('')
    .toUpperCase();
});
