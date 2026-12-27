# Booking slot presentation

For each venue-local date and selection, find the free intervals for eligible
employees who can perform every selected service. Only intervals long enough
for the combined service duration contribute to the grid. The earliest start
of those intervals anchors a single grid for that date and selection.

Advance by 15 minutes of elapsed time from that anchor. Offer a start at or
after the current instant when the entire appointment fits within one free
interval for the same employee. Associate each start with every employee who can take it.
Breaks and staggered shifts never reset the grid. Selecting one employee limits
the intervals used to anchor the grid. If the employee filter changes after a start is selected, the web and mobile clients keep that start when the full appointment still fits the new selection.

Compare instants, then display them in the venue time zone. Across daylight
saving changes this skips missing local times and keeps repeated local times
as distinct instants. The server still validates scheduling and conflicts
when the customer saves.

Availability requires active staff membership or ownership, an enabled assignment
to the venue and enabled links between the employee, services and venue. A saved
shift alone does not grant an assignment. When an older appointment uses a staff
member who is no longer assigned, staff can reassign it or cancel it explicitly.
A venue can retire once its active appointments have ended or have been moved or
cancelled. Past bookings and reviews retain their venue.

Venue hours and shifts accept complete periods. Clear both ends to remove a period.
A wholly unconfigured venue week leaves the employee's shifts unrestricted by venue
hours. Use `00:00` to end a period at midnight. Employee schedules apply to all
eligible services. Older service restrictions are readable and are interpreted as
general shift hours. They can be left unchanged or cleared. Adding or changing a
service restriction returns 400.

See [booking write invariants](booking-invariants.md) for entry points and lock order.
