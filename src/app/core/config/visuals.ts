export function storeMood(id: string): 'coffee' | 'bloom' | 'ink' | 'spice' {
  if (id.includes('bloom')) {
    return 'bloom';
  }
  if (id.includes('page')) {
    return 'ink';
  }
  if (id.includes('spice')) {
    return 'spice';
  }
  return 'coffee';
}
