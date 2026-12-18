export type BloodGroupCode = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';

export const BLOOD_GROUPS: ReadonlyArray<{
  code: BloodGroupCode;
  aboType: 'A' | 'B' | 'AB' | 'O';
  rhFactor: '+' | '-';
  description: string;
}> = [
  { code: 'O-', aboType: 'O', rhFactor: '-', description: 'Universal red blood cell donor; can receive only O-.' },
  { code: 'O+', aboType: 'O', rhFactor: '+', description: 'Most common blood type; can donate RBCs to all Rh+ recipients.' },
  { code: 'A-', aboType: 'A', rhFactor: '-', description: 'Can donate RBCs to A-, A+, AB-, and AB+ recipients.' },
  { code: 'A+', aboType: 'A', rhFactor: '+', description: 'Can donate RBCs to A+ and AB+ recipients.' },
  { code: 'B-', aboType: 'B', rhFactor: '-', description: 'Can donate RBCs to B-, B+, AB-, and AB+ recipients.' },
  { code: 'B+', aboType: 'B', rhFactor: '+', description: 'Can donate RBCs to B+ and AB+ recipients.' },
  { code: 'AB-', aboType: 'AB', rhFactor: '-', description: 'Can donate RBCs to AB- and AB+ recipients.' },
  { code: 'AB+', aboType: 'AB', rhFactor: '+', description: 'Universal red blood cell recipient; can donate RBCs only to AB+.' },
] as const;

/**
 * Validated Red Blood Cell (RBC) ABO/Rh compatibility matrix.
 * Key = Recipient blood group, Value = Compatible donor blood groups.
 */
export const COMPATIBLE_DONORS_FOR_RECIPIENT: Record<BloodGroupCode, ReadonlyArray<BloodGroupCode>> = {
  'O-': ['O-'],
  'O+': ['O-', 'O+'],
  'A-': ['O-', 'A-'],
  'A+': ['O-', 'O+', 'A-', 'A+'],
  'B-': ['O-', 'B-'],
  'B+': ['O-', 'O+', 'B-', 'B+'],
  'AB-': ['O-', 'A-', 'B-', 'AB-'],
  'AB+': ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'],
};

/**
 * Reverse lookup: Key = Donor blood group, Value = Recipient blood groups this donor can support.
 */
export const COMPATIBLE_RECIPIENTS_FOR_DONOR: Record<BloodGroupCode, ReadonlyArray<BloodGroupCode>> = {
  'O-': ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'],
  'O+': ['O+', 'A+', 'B+', 'AB+'],
  'A-': ['A-', 'A+', 'AB-', 'AB+'],
  'A+': ['A+', 'AB+'],
  'B-': ['B-', 'B+', 'AB-', 'AB+'],
  'B+': ['B+', 'AB+'],
  'AB-': ['AB-', 'AB+'],
  'AB+': ['AB+'],
};

export function isBloodGroupCode(value: string): value is BloodGroupCode {
  return value in COMPATIBLE_DONORS_FOR_RECIPIENT;
}

export function canDonateRbcTo(donorGroup: BloodGroupCode, recipientGroup: BloodGroupCode): boolean {
  return COMPATIBLE_DONORS_FOR_RECIPIENT[recipientGroup].includes(donorGroup);
}

export function getCompatibleDonorGroups(recipientGroup: BloodGroupCode): ReadonlyArray<BloodGroupCode> {
  return COMPATIBLE_DONORS_FOR_RECIPIENT[recipientGroup];
}

export function getCompatibleRecipientGroups(donorGroup: BloodGroupCode): ReadonlyArray<BloodGroupCode> {
  return COMPATIBLE_RECIPIENTS_FOR_DONOR[donorGroup];
}
