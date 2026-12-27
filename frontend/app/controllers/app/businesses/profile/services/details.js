import Controller from '@ember/controller';
import { averageRating } from 'frontend/utils/records';

export default class ServicesDetailsController extends Controller {
  get averageRating() {
    return averageRating(this.model.reviews);
  }
}
