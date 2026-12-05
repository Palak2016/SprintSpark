TECH_STACK_OPTIONS = (
    "Angular",
    "AWS",
    "Azure",
    "Bootstrap",
    "C",
    "C#",
    "C++",
    "CI/CD",
    "Cypress",
    "Django",
    "Docker",
    ".NET",
    "Elasticsearch",
    "Express.js",
    "FastAPI",
    "Figma",
    "Firebase",
    "Flask",
    "Flutter",
    "GCP",
    "Go",
    "GraphQL",
    "HTML/CSS",
    "Java",
    "JavaScript",
    "Jest",
    "Jira",
    "Kotlin",
    "Kubernetes",
    "Laravel",
    "MongoDB",
    "MySQL",
    "Next.js",
    "Node.js",
    "Pandas",
    "PHP",
    "Playwright",
    "PostgreSQL",
    "Pytest",
    "Python",
    "PyTorch",
    "QA Testing",
    "React",
    "React Native",
    "Redis",
    "REST APIs",
    "Ruby",
    "Ruby on Rails",
    "Rust",
    "Selenium",
    "Spring Boot",
    "SQLite",
    "SQLAlchemy",
    "Swift",
    "Svelte",
    "Supabase",
    "Tailwind CSS",
    "TensorFlow",
    "Terraform",
    "TypeScript",
    "UI/UX",
    "Vite",
    "Vue.js",
)

import re

TECH_STACK_OPTIONS = (
    "Angular",
    "AWS",
    "Azure",
    "Bootstrap",
    "C",
    "C#",
    "C++",
    "CI/CD",
    "Cypress",
    "Django",
    "Docker",
    ".NET",
    "Elasticsearch",
    "Express.js",
    "FastAPI",
    "Figma",
    "Firebase",
    "Flask",
    "Flutter",
    "GCP",
    "Go",
    "GraphQL",
    "HTML/CSS",
    "Java",
    "JavaScript",
    "Jest",
    "Jira",
    "Kotlin",
    "Kubernetes",
    "Laravel",
    "MongoDB",
    "MySQL",
    "Next.js",
    "Node.js",
    "Pandas",
    "PHP",
    "Playwright",
    "PostgreSQL",
    "Pytest",
    "Python",
    "PyTorch",
    "QA Testing",
    "React",
    "React Native",
    "Redis",
    "REST APIs",
    "Ruby",
    "Ruby on Rails",
    "Rust",
    "Selenium",
    "Spring Boot",
    "SQLite",
    "SQLAlchemy",
    "Swift",
    "Svelte",
    "Supabase",
    "Tailwind CSS",
    "TensorFlow",
    "Terraform",
    "TypeScript",
    "UI/UX",
    "Vite",
    "Vue.js",
)

MAX_TECH_STACK_ITEMS = 20
MAX_TECH_NAME_LENGTH = 50
_TECH_STACK_BY_KEY = {option.casefold(): option for option in TECH_STACK_OPTIONS}
_CONTROL_OR_ANGLE_RE = re.compile(r"[\x00-\x1f\x7f<>]")


def normalize_tech_stack(values: list[str]) -> list[str]:
    """Normalize a mix of catalog and custom technology names."""
    if not isinstance(values, list):
        raise ValueError("Provide a list of technologies.")

    normalized: list[str] = []
    seen_keys: set[str] = set()
    for raw_value in values:
        if not isinstance(raw_value, str):
            raise ValueError("Each technology entry must be text.")
        cleaned = " ".join(raw_value.strip().split())
        if not cleaned:
            continue
        if "," in cleaned:
            raise ValueError("Enter each technology as a separate item without commas.")
        if _CONTROL_OR_ANGLE_RE.search(cleaned):
            raise ValueError("Technology names contain unsupported characters.")
        if len(cleaned) > MAX_TECH_NAME_LENGTH:
            raise ValueError(
                f"Each technology name must be {MAX_TECH_NAME_LENGTH} characters or fewer."
            )

        canonical = _TECH_STACK_BY_KEY.get(cleaned.casefold(), cleaned)
        key = canonical.casefold()
        if key not in seen_keys:
            normalized.append(canonical)
            seen_keys.add(key)

    if not normalized:
        raise ValueError("Select or enter at least one technology.")
    if len(normalized) > MAX_TECH_STACK_ITEMS:
        raise ValueError(f"Select up to {MAX_TECH_STACK_ITEMS} technologies.")
    return normalized
