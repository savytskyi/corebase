import { click, fillIn, render, settled } from '@ember/test-helpers';
import Service from '@ember/service';
import { hbs } from 'ember-cli-htmlbars';
import { module, test } from 'qunit';
import { setupRenderingTest } from 'frontend/tests/helpers';

module('Integration | Component | chat composer', function (hooks) {
  setupRenderingTest(hooks);

  hooks.beforeEach(function () {
    const state = this;
    this.sends = [];
    this.rejectRead = false;
    this.rooms = ['1', '2'].map((id) => ({ id, otherUser: () => null }));
    this.set('room', this.rooms[0]);
    this.me = { id: '7', fullName: 'Customer' };
    this.business = { id: '1' };
    this.owner.register(
      'service:store',
      class extends Service {
        async query() {
          if (state.rejectRead) throw new Error('Offline');
          return [];
        }
        createRecord(_type, attributes) {
          return {
            ...attributes,
            save() {
              return new Promise((resolve) => {
                state.sends.push({
                  ...attributes,
                  resolve: () => {
                    this.id = String(state.sends.length);
                    resolve();
                  },
                });
              });
            },
          };
        }
      },
    );
    this.show = () =>
      render(hbs`<Messaging::ChatScreen
      @messageRoom={{this.room}} @me={{this.me}} @business={{this.business}}
    />`);
  });

  test('changing rooms discards the old draft before submitting anything', async function (assert) {
    await this.show();
    await fillIn('[aria-label=Message]', 'Only for room one');
    this.set('room', this.rooms[1]);
    await settled();
    assert.dom('[aria-label=Message]').hasValue('');
    await click('[aria-label=Send]');
    assert.deepEqual(this.sends, []);
  });

  test('a delayed send cannot clear the new room or replace its messages', async function (assert) {
    await this.show();
    await fillIn('[aria-label=Message]', 'Only for room one');
    await click('[aria-label=Send]');
    this.set('room', this.rooms[1]);
    await settled();
    await fillIn('[aria-label=Message]', 'Room two draft');
    assert.strictEqual(this.sends[0].roomId, '1');
    this.sends[0].resolve();
    await settled();
    assert.dom('[aria-label=Message]').hasValue('Room two draft');
    assert.dom('.chat-messages').doesNotIncludeText('Only for room one');
  });

  test('finishing a send clears only the submitted draft', async function (assert) {
    await this.show();
    await fillIn('[aria-label=Message]', 'Sent message');
    await click('[aria-label=Send]');
    await fillIn('[aria-label=Message]', 'Next message');
    this.sends[0].resolve();
    await settled();
    assert.dom('[aria-label=Message]').hasValue('Next message');
    assert.dom('.chat-messages').includesText('Sent message');
    await click('[aria-label=Send]');
    this.sends[1].resolve();
    await settled();
    assert.dom('[aria-label=Message]').hasValue('');
  });

  test('initial read failure is distinct from a conversation with no messages', async function (assert) {
    const { error } = console;
    console.error = () => {};
    try {
      this.rejectRead = true;
      await this.show();
      assert.dom('[role=alert]').hasText('Messages could not be loaded.');
      assert.dom('.chat-messages').doesNotIncludeText('No messages here yet');
      this.rejectRead = false;
      await click('.chat-messages button');
      assert.dom('.chat-messages').includesText('No messages here yet');
    } finally {
      console.error = error;
    }
  });
});
