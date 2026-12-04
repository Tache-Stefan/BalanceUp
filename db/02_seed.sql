BEGIN;

INSERT INTO categories (user_id, name, type, is_active)
VALUES
    -- Income
    (NULL, 'Salary', 'income', TRUE),
    (NULL, 'Scholarship', 'income', TRUE),
    (NULL, 'Allowance', 'income', TRUE),
    (NULL, 'Freelance', 'income', TRUE),
    (NULL, 'Gifts', 'income', TRUE),
    (NULL, 'Other Income', 'income', TRUE),
    -- Expense
    (NULL, 'Groceries', 'expense', TRUE),
    (NULL, 'Food Delivery & Dining', 'expense', TRUE),
    (NULL, 'Housing & Rent', 'expense', TRUE),
    (NULL, 'Utilities', 'expense', TRUE),
    (NULL, 'Transportation', 'expense', TRUE),
    (NULL, 'Subscriptions', 'expense', TRUE),
    (NULL, 'Entertainment', 'expense', TRUE),
    (NULL, 'Health', 'expense', TRUE),
    (NULL, 'Education', 'expense', TRUE),
    (NULL, 'Shopping', 'expense', TRUE),
    (NULL, 'Other Expense', 'expense', TRUE)
ON CONFLICT (LOWER(name), type) WHERE user_id IS NULL DO NOTHING;

INSERT INTO badges (name, description, icon, criteria_type, criteria_value, is_active)
VALUES
    (
        'Novice Saver',
        'Unlocked by reaching the 100 Points milestone through completed challenges and healthy budgeting.',
        'piggy-bank',
        'points',
        100,
        TRUE
    ),
    (
        'Budget Master',
        'Unlocked by reaching the 300 Points Silver Saver milestone through consistent budgeting.',
        'award',
        'points',
        300,
        TRUE
    ),
    (
        'Financial Guru',
        'Unlocked by reaching the 600 Points Gold milestone through sustained financial discipline.',
        'trophy',
        'points',
        600,
        TRUE
    ),
    (
        '7-Day Streak',
        'Maintain an active financial tracking streak for 7 consecutive days.',
        'flame',
        'streak_days',
        7,
        TRUE
    ),
    (
        '30-Day Streak',
        'Maintain an active financial tracking streak for 30 consecutive days.',
        'fire',
        'streak_days',
        30,
        TRUE
    ),
    (
        'First Quest Complete',
        'Complete your first spending challenge.',
        'check-circle',
        'challenges_completed',
        1,
        TRUE
    ),
    (
        'Challenge Champion',
        'Complete 5 spending challenges to build lasting money habits.',
        'medal',
        'challenges_completed',
        5,
        TRUE
    )
ON CONFLICT (name) DO NOTHING;

INSERT INTO users (email, password_hash, display_name, role, is_active)
VALUES
    (
        'admin@balanceup.app',
        '$2b$12$8pG4aSWNTOXUgRlrB5Fgi.cxRyx7NJzfo1M9bCywMPKFlZaannerC',
        'BalanceUp Admin',
        'admin',
        TRUE
    ),
    (
        'moderator@balanceup.app',
        '$2b$12$IMmMSG3df5J6M5bxumUvZe/cna3vlJZMa6dDH8V7jYYG6AWlrgvAC',
        'BalanceUp Moderator',
        'moderator',
        TRUE
    )
ON CONFLICT (LOWER(email)) DO NOTHING;

INSERT INTO articles (author_id, title, topic, reading_time_minutes, content, status, published_at)
SELECT
    u.id,
    v.title,
    v.topic,
    v.reading_time_minutes,
    v.content,
    'published'::article_status,
    NOW()
FROM users u
CROSS JOIN (
    VALUES
        (
            'Fixed vs. Variable Expenses: How to Prioritize Needs Over Wants',
            'Basics',
            4,
            E'## 1. The Difference That Saves You Money\n\nFixed costs stay about the same each month—think rent, student dorms, and phone subscriptions. Variable costs, like eating out and impulse snacks, change with your choices. Cover your essentials first, then decide what''s left for the extras.\n\n## 2. The Student 50/30/20 Rule\n\nAllocate 50% for needs, 30% for wants, and 20% directly into savings before planning weekend leisure.\n\n> Actionable Habit: Review your last 5 transactions in BalanceUp and tag which ones were true necessities.'
        ),
        (
            'How to Build Your First 1,000 RON Emergency Buffer',
            'Saving',
            3,
            E'## 1. Start Smaller Than You Think\n\nStep-by-step method to save small amounts without feeling restricted. Even setting aside 25 to 50 RON each week builds momentum quickly.\n\n## 2. Automate Your Savings Goal\n\nCreate a dedicated Emergency Buffer goal in BalanceUp and transfer your target amount right when your scholarship, allowance, or salary arrives.\n\n> Actionable Habit: Open your Savings Goals card today and set a 1,000 RON target with a realistic monthly contribution.'
        ),
        (
            'The Zero-Based Budgeting Method Explained',
            'Budgeting',
            5,
            E'## 1. Give Every Single Leu a Job\n\nZero-based budgeting means your monthly income minus your planned expenses and savings equals zero. Nothing is left unplanned or accidentally spent.\n\n## 2. Adjust Without Guilt\n\nIf groceries cost a little more this week, simply shift funds from another flexible category. A budget is a living plan, not a punishment.\n\n> Actionable Habit: Set monthly category limits for your top 3 spending categories so BalanceUp alerts you proactively at 80%.'
        ),
        (
            'Smart Grocery Shopping on a Tight Schedule',
            'Student Life',
            3,
            E'## 1. Plan Three Core Meals\n\nMeal planning and bulk buying strategies that cut dining-out costs in half. Pick three versatile meals you actually enjoy cooking during busy exam weeks.\n\n## 2. Shop With a List, Never Hungry\n\nChecking your pantry before heading to the store prevents duplicate purchases and food waste while keeping your Groceries budget comfortably green.\n\n> Actionable Habit: Write a 10-item grocery list on Sunday and compare your weekly food delivery spending before and after.'
        )
) AS v(title, topic, reading_time_minutes, content)
WHERE LOWER(u.email) = 'moderator@balanceup.app'
  AND NOT EXISTS (
      SELECT 1 FROM articles a WHERE LOWER(a.title) = LOWER(v.title)
  );

COMMIT;
