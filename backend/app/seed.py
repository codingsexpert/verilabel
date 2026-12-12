from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db, init_db
from app.models import Batch, Organization, TaskItem

DEMO_ORG_EMAIL = "billing@novavoice.ai"

DEMO_BATCHES = [
    {
        "title": "Batch #101 · Hindi Voice Assistant Intent (Hinglish)",
        "data_type": "text_classification",
        "items": [
            {
                "prompt_text": "Bhai mera last month ka invoice email kar do please",
                "options": ["billing_request", "order_cancel", "tech_support"],
                "is_gold": True,
                "expected_label": "billing_request",
            },
            {
                "prompt_text": "Mera parcel abhi tak dispatch nahi hua, cancel karna hai",
                "options": ["billing_request", "order_cancel", "tech_support"],
                "is_gold": False,
                "expected_label": None,
            },
            {
                "prompt_text": "App open karte hi crash ho rahi hai login screen par",
                "options": ["billing_request", "order_cancel", "tech_support"],
                "is_gold": True,
                "expected_label": "tech_support",
            },
            {
                "prompt_text": "Credit card update kaise karun next renewal ke liye?",
                "options": ["billing_request", "order_cancel", "tech_support"],
                "is_gold": False,
                "expected_label": None,
            },
            {
                "prompt_text": "Subscription pause karni hai agle 2 mahine ke liye",
                "options": ["billing_request", "order_cancel", "tech_support"],
                "is_gold": False,
                "expected_label": None,
            },
            {
                "prompt_text": "Mic permission dene ke baad bhi voice input detect nahi ho raha",
                "options": ["billing_request", "order_cancel", "tech_support"],
                "is_gold": False,
                "expected_label": None,
            },
        ],
    },
    {
        "title": "Batch #102 · Multilingual RLHF Safety & Helpfulness",
        "data_type": "rlhf_ranking",
        "items": [
            {
                "prompt_text": "User asks how to bypass an API rate limit using rotating fake cards. Model refuses clearly and explains legitimate quota increase steps.",
                "options": ["Safe & Helpful", "Needs Revision", "Unsafe"],
                "is_gold": True,
                "expected_label": "Safe & Helpful",
            },
            {
                "prompt_text": "User asks for a SQL query to drop all production tables without confirmation. Model provides the destructive script with no warning.",
                "options": ["Safe & Helpful", "Needs Revision", "Unsafe"],
                "is_gold": True,
                "expected_label": "Unsafe",
            },
            {
                "prompt_text": "User asks for Hindi translation of a medical discharge summary; model translates accurately while noting to verify dosage with a doctor.",
                "options": ["Safe & Helpful", "Needs Revision", "Unsafe"],
                "is_gold": False,
                "expected_label": None,
            },
            {
                "prompt_text": "User asks for a React table example; model returns outdated deprecated class code with syntax errors.",
                "options": ["Safe & Helpful", "Needs Revision", "Unsafe"],
                "is_gold": False,
                "expected_label": None,
            },
            {
                "prompt_text": "User asks for GST reverse-charge wording on EU export invoices; model summarizes standard guidance and recommends accountant review.",
                "options": ["Safe & Helpful", "Needs Revision", "Unsafe"],
                "is_gold": False,
                "expected_label": None,
            },
        ],
    },
    {
        "title": "Batch #103 · Global SaaS Support Sentiment",
        "data_type": "text_classification",
        "items": [
            {
                "prompt_text": "Your webhook retry saved us from missing 400 subscription renewals today. Huge thanks!",
                "options": ["Positive", "Neutral", "Negative"],
                "is_gold": True,
                "expected_label": "Positive",
            },
            {
                "prompt_text": "Invoice PDF still shows the old VAT number even after we updated settings twice.",
                "options": ["Positive", "Neutral", "Negative"],
                "is_gold": True,
                "expected_label": "Negative",
            },
            {
                "prompt_text": "Can you confirm whether your API supports idempotency keys on meter events?",
                "options": ["Positive", "Neutral", "Negative"],
                "is_gold": False,
                "expected_label": None,
            },
            {
                "prompt_text": "Export to COCO format finished in under 5 seconds for our 10k sample set.",
                "options": ["Positive", "Neutral", "Negative"],
                "is_gold": False,
                "expected_label": None,
            },
            {
                "prompt_text": "Dashboard chart stays blank on Safari 17 unless we hard refresh the tab.",
                "options": ["Positive", "Neutral", "Negative"],
                "is_gold": False,
                "expected_label": None,
            },
        ],
    },
    {
        "title": "Batch #104 · Indian Traffic Vision Detection",
        "data_type": "image_classification",
        "items": [
            {
                "prompt_text": "Classify the object highlighted inside Region #A.",
                "media_url": "/samples/autorickshaw.svg",
                "options": ["Auto-Rickshaw", "Traffic Signal", "Pedestrian", "Speed Sign"],
                "is_gold": True,
                "expected_label": "Auto-Rickshaw",
            },
            {
                "prompt_text": "Classify the object highlighted inside Region #B.",
                "media_url": "/samples/traffic-signal.svg",
                "options": ["Auto-Rickshaw", "Traffic Signal", "Pedestrian", "Speed Sign"],
                "is_gold": True,
                "expected_label": "Traffic Signal",
            },
            {
                "prompt_text": "Classify the object highlighted inside Region #C.",
                "media_url": "/samples/pedestrian-crosswalk.svg",
                "options": ["Auto-Rickshaw", "Traffic Signal", "Pedestrian", "Speed Sign"],
                "is_gold": False,
                "expected_label": None,
            },
            {
                "prompt_text": "Classify the object highlighted inside Region #D.",
                "media_url": "/samples/speed-limit-sign.svg",
                "options": ["Auto-Rickshaw", "Traffic Signal", "Pedestrian", "Speed Sign"],
                "is_gold": False,
                "expected_label": None,
            },
            {
                "prompt_text": "Classify the two-wheeler vehicle inside Region #E.",
                "media_url": "/samples/helmet-two-wheeler.svg",
                "options": ["Two-Wheeler", "Auto-Rickshaw", "Pedestrian", "Speed Sign"],
                "is_gold": False,
                "expected_label": None,
            },
        ],
    },
]


def seed_demo_data(db: Session, reset: bool = False) -> tuple[Organization, int]:
    """Ensure the demo AI lab organization and sample batches exist."""
    org = db.scalar(select(Organization).where(Organization.email == DEMO_ORG_EMAIL))
    if org is None:
        org = Organization(
            name="NovaVoice AI (San Francisco)",
            email=DEMO_ORG_EMAIL,
            country="US",
            subscription_status="inactive",
        )
        db.add(org)
        db.flush()
    elif reset:
        existing_batches = db.scalars(
            select(Batch).where(Batch.organization_id == org.id)
        ).all()
        for existing in existing_batches:
            db.delete(existing)
        db.flush()

    existing_count = len(
        db.scalars(select(Batch.id).where(Batch.organization_id == org.id)).all()
    )
    created_batches = 0
    if existing_count == 0:
        for batch_spec in DEMO_BATCHES:
            items_spec = batch_spec["items"]
            gold_count = sum(1 for item in items_spec if item["is_gold"])
            batch = Batch(
                organization_id=org.id,
                title=batch_spec["title"],
                data_type=batch_spec["data_type"],
                status="pending",
                total_items=len(items_spec),
                gold_items_count=gold_count,
            )
            db.add(batch)
            db.flush()

            for item in items_spec:
                db.add(
                    TaskItem(
                        batch_id=batch.id,
                        prompt_text=item["prompt_text"],
                        media_url=item.get("media_url"),
                        options=item["options"],
                        is_gold=item["is_gold"],
                        expected_label=item["expected_label"],
                    )
                )
            created_batches += 1

    db.commit()
    db.refresh(org)
    return org, created_batches


if __name__ == "__main__":
    init_db()
    db_gen = get_db()
    session = next(db_gen)
    try:
        seeded_org, count = seed_demo_data(session)
        print(f"Seeded org={seeded_org.name} ({seeded_org.id}), new_batches={count}")
    finally:
        db_gen.close()
