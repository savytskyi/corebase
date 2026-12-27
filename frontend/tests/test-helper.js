import Application from 'frontend/app';
import config from 'frontend/config/environment';
import * as QUnit from 'qunit';
import { setApplication } from '@ember/test-helpers';
import { setup } from 'qunit-dom';
import { start } from 'ember-qunit';
import { waitForResponses } from 'frontend/tests/helpers/response-waiter';

setApplication(Application.create(config.APP));

setup(QUnit.assert);
waitForResponses();

start();
