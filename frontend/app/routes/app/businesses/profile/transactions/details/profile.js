import BusinessRoute from 'frontend/lib/business-route';

export default class TransactionProfileRoute extends BusinessRoute {
  requiredRole = 'isManagerOrAbove';
}
