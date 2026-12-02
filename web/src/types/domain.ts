export type ExperienceLevel = "beginner" | "intermediate" | "advanced";
export type TaskStatus = "not_started" | "in_progress" | "completed" | "skipped" | "saved_for_later";
export type ProblemStatus = "not_started" | "attempted" | "solved" | "needs_revision";

export interface UserProfile {
  id: string;
  email: string | null;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  bio: string | null;
  country: string | null;
  experience_level: ExperienceLevel | null;
  learning_goals: string[];
  preferred_platforms: string[];
  daily_study_goal_minutes: number;
  preferred_study_days: string[];
  timezone: string;
  onboarding_completed: boolean;
  onboarding_completed_at: string | null;
  onboarding_current_step: number;
  profile_setup_completed: boolean;
  is_admin?: boolean;
}

export interface OnboardingResponse {
  onboarding_completed: boolean;
  onboarding_completed_at: string | null;
  onboarding_current_step: number;
  profile_setup_completed: boolean;
  profile: UserProfile;
}
