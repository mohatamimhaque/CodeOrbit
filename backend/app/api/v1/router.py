from fastapi import APIRouter

from app.api.v1 import (
    admin_content,
    analytics,
    contests,
    dashboard,
    integrations,
    onboarding,
    problems,
    profiles,
    revisions,
    roadmaps,
    study_sessions,
    sync,
)

api_router = APIRouter()
api_router.include_router(onboarding.router)
api_router.include_router(profiles.router)
api_router.include_router(roadmaps.router)
api_router.include_router(dashboard.router)
api_router.include_router(problems.router)
api_router.include_router(revisions.router)
api_router.include_router(integrations.router)
api_router.include_router(contests.router)
api_router.include_router(study_sessions.router)
api_router.include_router(analytics.router)
api_router.include_router(sync.router)
api_router.include_router(admin_content.router)
