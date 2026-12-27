import ENV from 'frontend/config/environment';

export default function apiUrl(path) {
  const { api_host, api_prefix } = ENV.APP;
  return `${api_host}/${api_prefix}${path}`;
}
