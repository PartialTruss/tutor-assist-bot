export type BirthdayCalendar = "shamsi" | "gregorian";

export interface StudentBirthday {
  id: string;
  studentName: string;
  calendar: BirthdayCalendar;
  /** Month in the stored calendar, 1–12. */
  month: number;
  /** Day in the stored calendar. */
  day: number;
  /** Year in the stored calendar, when known. Used for age. */
  birthYear?: number;
  notes?: string;
  createdAt: Date;
}

export interface NewStudentBirthday {
  studentName: string;
  calendar: BirthdayCalendar;
  month: number;
  day: number;
  birthYear?: number;
  notes?: string;
}

export interface YearMonthDay {
  year: number;
  month: number;
  day: number;
}

export interface Occasion {
  title: string;
  holiday: boolean;
  highlighted: boolean;
}

export interface DailyEvents {
  holidays: Occasion[];
  iranianOccasions: Occasion[];
  gregorianObservances: Occasion[];
}
