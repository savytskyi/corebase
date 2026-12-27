import { helper } from '@ember/component/helper';
import ENV from 'frontend/config/environment';

// {{app-config "brand_name"}}: read a build-time setting from config.APP
export default helper(function appConfig([key]) {
  return ENV.APP[key];
});
