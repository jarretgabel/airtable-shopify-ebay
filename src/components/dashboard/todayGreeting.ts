/** Signal Path "Today": greeting line for the top of the home page. */
export function getTodayGreeting(name: string | null | undefined, now = new Date()): string {
  const hour = now.getHours();
  const part = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const first = (name ?? '').split('·')[0]?.trim().split(/\s+/)[0] ?? '';
  return first ? `${part}, ${first}.` : `${part}.`;
}
