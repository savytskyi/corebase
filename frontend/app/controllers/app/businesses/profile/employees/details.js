import Controller from '@ember/controller';
import { service } from '@ember/service';
import { averageRating, reviewsOfEmployee } from 'frontend/utils/records';

export default class EmployeesDetailsController extends Controller {
  @service currentBusiness;

  get averageRating() {
    return averageRating(
      reviewsOfEmployee(this.model.reviews, this.model.user.id),
    );
  }
}
