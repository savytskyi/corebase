import Controller from '@ember/controller';
import { averageRating, reviewsOfEmployee } from 'frontend/utils/records';

export default class CustomerEmployeesDetailsController extends Controller {
  get averageRating() {
    return averageRating(
      reviewsOfEmployee(this.model.reviews, this.model.employee.id),
    );
  }
}
