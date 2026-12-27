'use strict';
// The restart regression kills this process while its provider attempt is in flight.
const h = require('./harness');
const {recoverInterrupted} = require('../../models/notifications');

async function start() {
    await h.start();
    if (process.argv[2] === 'recover') {
        // Advance the recovery clock past the inactivity cutoff without a wall-clock delay.
        await recoverInterrupted(new Date(Date.now() + 16 * 60 * 1000));
    } else {
        const accepted = process.argv[2] === 'accepted';
        h.on('mail.send', async () => {
            if (!accepted) {
                process.send('before acceptance');
                return new Promise(() => {});
            }
            // Block the status write after the provider has accepted the message.
            await new Promise((ready) => {
                h.knex.transaction(async (trx) => {
                    await trx('notification_users').where({delivery_state: 'sending'}).forUpdate().first();
                    ready();
                    await new Promise(() => {});
                });
            });
            return {id: 'accepted_by_provider'};
        });
        if (accepted) {
            h.knex.on('query', ({sql}) => {
                if (sql.startsWith('update "notification_users"') && sql.includes('"is_sent"')) {
                    process.send('after acceptance');
                }
            });
        }
    }
    process.send({url: h.url()});
}

start().catch((err) => {
    console.error(err);
    process.exit(1);
});
