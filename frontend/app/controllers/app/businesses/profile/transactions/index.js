import Controller from '@ember/controller';

export default class TransactionsIndexController extends Controller {
  // The latest first, as the server sorts them.
  get sortedObjects() {
    return this.model.transactions.records.slice();
  }
}
