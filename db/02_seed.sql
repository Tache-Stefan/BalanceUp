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

COMMIT;
