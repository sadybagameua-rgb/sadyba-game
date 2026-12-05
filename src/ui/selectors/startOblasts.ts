import counts from '../../data/fields/counts.json';

const collator = new Intl.Collator('uk');

export function selectStartOblasts(): { id: string; name: string; fieldCount: number }[] {
  return Object.entries(counts)
    .filter(([, value]) => value.totalFields > 0)
    .map(([id, value]) => ({ id, name: value.name, fieldCount: value.totalFields }))
    .sort((a, b) => collator.compare(
      a.name.replace(/^(м\. |АР )/, ''),
      b.name.replace(/^(м\. |АР )/, ''),
    ));
}

export function shouldShowStartScreen({ hasSave, hasBackup, saveDisabled }: {
  hasSave: boolean;
  hasBackup: boolean;
  saveDisabled: boolean;
}): boolean {
  return !hasSave && !hasBackup && !saveDisabled;
}
