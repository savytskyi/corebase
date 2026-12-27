// Whether the server wants the current password with this change, because the person
// signed in a while ago.
export default function needsCurrentPassword(error) {
  return (error?.payload ?? error)?.code === 'current_password_required';
}
