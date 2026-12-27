import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import {
  discardChanges,
  removeAfterConfirmation,
} from 'frontend/utils/records';
import { copySchedule, timeframesOf } from 'frontend/utils/schedule';

const WORKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];

export default class EmployeesScheduleController extends Controller {
  @service currentBusiness;
  @service store;

  @tracked selectedVenue;
  @tracked selectedSchedule;
  @tracked isEditable = false;
  @tracked newSchedules = [];

  get venuesArray() {
    return this.model.venues?.slice() ?? [];
  }

  get schedulesArray() {
    return [
      ...(this.model.schedules?.slice() ?? []),
      ...this.newSchedules,
    ].filter((schedule) => !schedule.isDeleted);
  }

  // The next employee has other schedules, maybe in another business.
  reset() {
    discardChanges(this.selectedSchedule);
    this.selectedVenue = null;
    this.selectedSchedule = null;
    this.isEditable = false;
    this.newSchedules = [];
  }

  @action
  toggleEditMode() {
    this.isEditable = !this.isEditable;
  }

  @action
  onCancel() {
    this.isEditable = false;
    if (this.selectedSchedule?.isNew) {
      this.selectedSchedule = null;
    }
  }

  @action
  onDone(schedule) {
    const { user, businessId, schedules } = this.model;
    // Saving takes a while: by now another employee or venue may be shown.
    if (
      Number(schedule.employeeId) === Number(user.id) &&
      Number(schedule.businessId) === Number(businessId) &&
      !schedules?.slice().includes(schedule) &&
      !this.newSchedules.includes(schedule)
    ) {
      this.newSchedules = [...this.newSchedules, schedule];
    }
    if (schedule === this.selectedSchedule) {
      this.isEditable = false;
    }
  }

  @action
  onSelectVenueAndSchedule(schedule, venue) {
    if (schedule !== this.selectedSchedule) {
      discardChanges(this.selectedSchedule);
      this.isEditable = false;
    }
    this.selectedSchedule = schedule;
    this.selectedVenue = venue;
  }

  @action
  copyFromVenue() {
    copySchedule(this.selectedVenue, this.selectedSchedule);
    alert(
      'Schedule has been updated. Do not forget to review and save it at the bottom of the page',
    );
  }

  @action
  async removeSchedule() {
    const schedule = this.selectedSchedule;
    await removeAfterConfirmation(
      schedule,
      'Schedule',
      "The Employee won't be visible in the selected Venue for Booking anymore",
    );
    if (schedule.isDeleted && schedule === this.selectedSchedule) {
      this.selectedSchedule = null;
      this.isEditable = false;
    }
  }

  // Starts from the usual working week.
  @action
  createSchedule() {
    const hours = {};
    for (const day of WORKDAYS) {
      const [morning, afternoon] = timeframesOf(day);
      hours[morning.startKey] = '08:00:00';
      hours[morning.endKey] = '12:00:00';
      hours[afternoon.startKey] = '13:00:00';
      hours[afternoon.endKey] = '18:00:00';
    }
    this.selectedSchedule = this.store.createRecord('employeeSchedule', {
      businessId: this.selectedVenue.businessId,
      employeeId: this.model.user.id,
      venueId: this.selectedVenue.id,
      ...hours,
    });
    this.isEditable = true;
  }
}
