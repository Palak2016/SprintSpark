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

_TECH_STACK_BY_KEY = {option.casefold(): option for option in TECH_STACK_OPTIONS}


def normalize_tech_stack(values: list[str]) -> list[str]:
    if not isinstance(values, list):
        raise ValueError("Choose technologies from the available options.")

    normalized = []
    seen = set()
    for value in values:
        option = _TECH_STACK_BY_KEY.get(value.strip().casefold()) if isinstance(value, str) else None
        if option is None:
            raise ValueError("Choose technologies from the available options.")
        if option not in seen:
            normalized.append(option)
            seen.add(option)
    if not normalized:
        raise ValueError("Select at least one technology.")
    return normalized
