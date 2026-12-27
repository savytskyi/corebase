import { module, test } from 'qunit';
import { click, render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import ApplicationAdapter from 'frontend/adapters/application';
import { setupRenderingTest } from 'frontend/tests/helpers';

module('Integration | Component | chat screen', function (hooks) {
  setupRenderingTest(hooks);

  test('requests bounded history and prepends an older page in order', async function (assert) {
    const queries = [];
    this.owner.register(
      'adapter:message',
      class extends ApplicationAdapter {
        async query(_store, _type, query) {
          queries.push(query);
          const ids = query.before_id ? [1, 2] : [3, 4];
          return {
            data: ids.map((id) => ({
              type: 'message',
              id: String(id),
              attributes: {
                room_id: 7,
                user_id: 2,
                message_body: 'Message ' + id,
                created_at: '2026-01-01T10:00:00Z',
              },
            })),
            meta: { has_more: !query.before_id },
          };
        }
      },
    );
    this.room = this.owner
      .lookup('service:store')
      .createRecord('message-room', {
        id: '7',
      });
    this.business = { id: '1' };
    this.me = { id: '1', fullName: 'Customer' };

    await render(hbs`<Messaging::ChatScreen
      @messageRoom={{this.room}}
      @business={{this.business}}
      @me={{this.me}}
      @isCustomerSide={{true}}
    />`);
    const messages = () =>
      Array.from(this.element.querySelectorAll('.chat-bubble'), (p) =>
        p.textContent.trim(),
      );
    assert.deepEqual(queries, [
      { room_id: '7', business_id: '1', page_size: 50 },
    ]);
    assert.deepEqual(messages(), ['Message 3', 'Message 4']);

    await click('.chat-messages button');
    assert.strictEqual(queries[1].before_id, '3');
    assert.deepEqual(messages(), [
      'Message 1',
      'Message 2',
      'Message 3',
      'Message 4',
    ]);
    assert.dom('.chat-messages button').doesNotExist();
  });
});
