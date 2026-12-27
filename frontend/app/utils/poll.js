import { registerDestructor } from '@ember/destroyable';

// Calls `load` now and then every `interval` ms for as long as the owner exists.
// A call that takes longer than the interval is waited for, not repeated.
export default function poll(owner, load, interval = 10000) {
  let isLoading = false;
  async function run() {
    if (isLoading) {
      return;
    }
    isLoading = true;
    try {
      await load();
    } catch (error) {
      console.error(error);
    } finally {
      isLoading = false;
    }
  }
  const timer = setInterval(run, interval);
  registerDestructor(owner, () => clearInterval(timer));
  run();
}
