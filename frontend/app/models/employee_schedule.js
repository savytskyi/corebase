import Model, { attr } from '@ember-data/model';
import validateSchedule from 'frontend/utils/schedule';

export default class EmployeeScheduleModel extends Model {
  @attr('number') businessId;
  @attr('number') employeeId;
  @attr('number') serviceId;
  @attr('number') venueId;

  @attr('string') monday1Start;
  @attr('string') monday1End;
  @attr('string') monday2Start;
  @attr('string') monday2End;
  @attr('string') monday3Start;
  @attr('string') monday3End;

  @attr('string') tuesday1Start;
  @attr('string') tuesday1End;
  @attr('string') tuesday2Start;
  @attr('string') tuesday2End;
  @attr('string') tuesday3Start;
  @attr('string') tuesday3End;

  @attr('string') wednesday1Start;
  @attr('string') wednesday1End;
  @attr('string') wednesday2Start;
  @attr('string') wednesday2End;
  @attr('string') wednesday3Start;
  @attr('string') wednesday3End;

  @attr('string') thursday1Start;
  @attr('string') thursday1End;
  @attr('string') thursday2Start;
  @attr('string') thursday2End;
  @attr('string') thursday3Start;
  @attr('string') thursday3End;

  @attr('string') friday1Start;
  @attr('string') friday1End;
  @attr('string') friday2Start;
  @attr('string') friday2End;
  @attr('string') friday3Start;
  @attr('string') friday3End;

  @attr('string') saturday1Start;
  @attr('string') saturday1End;
  @attr('string') saturday2Start;
  @attr('string') saturday2End;
  @attr('string') saturday3Start;
  @attr('string') saturday3End;

  @attr('string') sunday1Start;
  @attr('string') sunday1End;
  @attr('string') sunday2Start;
  @attr('string') sunday2End;
  @attr('string') sunday3Start;
  @attr('string') sunday3End;

  @attr('date') createdAt;
  @attr('date') updatedAt;

  validateAndReturnErrorIfAny() {
    return validateSchedule(this);
  }
}
