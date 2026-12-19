export interface HomeSection {
  id: string
  en: string
  it: string
  /** Off unless the person (or their coach) turns it on. */
  hidden?: boolean
  /** Shown only to people who log workouts in the app. */
  training?: boolean
  /** Shown only to the family coach (chosen in Forza! Coach). */
  coach?: boolean
  /** Shown only with "Energy and weight in detail" turned on. */
  energy?: boolean
}
export declare const HOME_SECTIONS: HomeSection[]
export declare function homeOrder(saved: unknown): string[]
export declare function homeHidden(saved: unknown): string[]
