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
        'mihai.radulescu@balanceup.app',
        '$2b$12$IMmMSG3df5J6M5bxumUvZe/cna3vlJZMa6dDH8V7jYYG6AWlrgvAC',
        'Mihai Radulescu',
        'moderator',
        TRUE
    ),
    (
        'elena.dumitru@balanceup.app',
        '$2b$12$IMmMSG3df5J6M5bxumUvZe/cna3vlJZMa6dDH8V7jYYG6AWlrgvAC',
        'Elena Dumitru',
        'moderator',
        TRUE
    ),
    (
        'radu.ionescu@balanceup.app',
        '$2b$12$IMmMSG3df5J6M5bxumUvZe/cna3vlJZMa6dDH8V7jYYG6AWlrgvAC',
        'Radu Ionescu',
        'moderator',
        TRUE
    ),
    (
        'andrei.m@balanceup.app',
        '$2b$12$IMmMSG3df5J6M5bxumUvZe/cna3vlJZMa6dDH8V7jYYG6AWlrgvAC',
        'Andrei M.',
        'user',
        TRUE
    ),
    (
        'ioana.t@balanceup.app',
        '$2b$12$IMmMSG3df5J6M5bxumUvZe/cna3vlJZMa6dDH8V7jYYG6AWlrgvAC',
        'Ioana T.',
        'user',
        TRUE
    ),
    (
        'simona.v@balanceup.app',
        '$2b$12$IMmMSG3df5J6M5bxumUvZe/cna3vlJZMa6dDH8V7jYYG6AWlrgvAC',
        'Simona V.',
        'user',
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
WHERE LOWER(u.email) = 'mihai.radulescu@balanceup.app'
  AND NOT EXISTS (
      SELECT 1 FROM articles a WHERE LOWER(a.title) = LOWER(v.title)
  );

INSERT INTO moderator_profiles (
    user_id,
    headline,
    specialization,
    experience_years,
    bio,
    education,
    accreditation_details,
    methodology,
    plan_title,
    plan_highlights,
    is_listed,
    consultation_price,
    consultation_duration_min,
    availability_notes,
    verification_status,
    verified_by,
    verified_at
)
SELECT
    u.id,
    v.headline,
    v.specialization,
    v.experience_years,
    v.bio,
    v.education,
    v.accreditation_details,
    v.methodology,
    v.plan_title,
    v.plan_highlights::jsonb,
    TRUE,
    v.consultation_price,
    v.consultation_duration_min,
    v.availability_notes,
    'approved'::verification_status,
    adm.id,
    NOW()
FROM (
    VALUES
        (
            'mihai.radulescu@balanceup.app',
            'Certified Financial Planner & Budgeting Coach',
            'Student Budgeting & Cost Cutting',
            4,
            'Specialized in guiding university students through their first years of financial independence. I focus on eliminating stress around variable spending, optimizing fixed bills, and designing realistic, low-friction savings routines that stick.',
            'B.Sc. in Finance & Banking (ASE Bucharest), M.Sc. in Behavioral Economics.',
            'Certified Financial Planner (CFP), European Financial Advisor (EFA).',
            'Advanced cash flow modeling with Excel/Python, zero-based budgeting systems, and habit-tracking frameworks tailored to student life.',
            '3-Month Student Starter Plan',
            '["Personalized monthly budget architecture based on your income profile", "Weekly check-in checklist to keep impulse spending under control", "Complete action plan with habit trackers and milestone goals"]',
            99.00,
            45,
            'Mon-Fri 16:00-20:00 EET'
        ),
        (
            'elena.dumitru@balanceup.app',
            'Emergency Fund Strategist & Personal Finance Mentor',
            'Emergency Fund & Saving Discipline',
            6,
            'Helping young professionals and students move from paycheck-to-paycheck stress to a calm, automated emergency fund without giving up the experiences they care about.',
            'B.Sc. in Economics (Babes-Bolyai University), Certified Money Coach.',
            'Accredited Financial Counselor (AFC), Behavioral Savings Specialist.',
            'Pay-yourself-first automation, envelope spending buckets, and step-by-step micro-saving challenges built around irregular student income.',
            'Fast Emergency Buffer Roadmap',
            '["Custom 1,000-2,500 RON emergency buffer timeline tailored to your cash flow", "Subscription and recurring-expense audit to free up monthly savings", "Automated savings split blueprint and milestone review session"]',
            120.00,
            50,
            'Tue-Thu 14:00-19:00 EET'
        ),
        (
            'radu.ionescu@balanceup.app',
            'Fixed-Cost Optimizer & Debt-Free Graduation Coach',
            'Debt Elimination & Fixed Costs',
            5,
            'Focused on helping students restructure rent, utilities, and credit installments so they graduate debt-free with clear monthly visibility and predictable savings.',
            'M.Sc. in Financial Management (ASE Bucharest).',
            'European Financial Planner (EFP), Debt & Cash Flow Advisory Certificate.',
            'Fixed-cost ratio diagnostics, debt-avalanche scheduling, and quarterly budget rebalancing templates.',
            'Zero-Debt Graduation Strategy',
            '["Complete audit of fixed costs, rent ratio, and recurring obligations", "Structured debt payoff calendar with zero-surprise monthly buffers", "1-on-1 Q&A follow-up to adjust your plan after the first month"]',
            140.00,
            60,
            'Mon, Wed, Fri 17:00-21:00 EET'
        )
) AS v(
    email,
    headline,
    specialization,
    experience_years,
    bio,
    education,
    accreditation_details,
    methodology,
    plan_title,
    plan_highlights,
    consultation_price,
    consultation_duration_min,
    availability_notes
)
JOIN users u ON LOWER(u.email) = v.email
JOIN users adm ON LOWER(adm.email) = 'admin@balanceup.app'
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO consultation_requests (
    user_id,
    moderator_id,
    message,
    status,
    user_contact,
    moderator_contact,
    responded_at,
    completed_at,
    review_rating,
    review_comment,
    review_created_at
)
SELECT
    stu.id,
    adv.id,
    v.message,
    'completed'::consultation_status,
    stu.email,
    adv.email,
    NOW(),
    NOW(),
    v.rating,
    v.comment,
    NOW()
FROM (
    VALUES
        (
            'andrei.m@balanceup.app',
            'mihai.radulescu@balanceup.app',
            'Looking to organize my student rent and reduce weekend delivery spending.',
            5.0,
            'The 3-Month Starter Plan helped me organize my rent and stop overspending on delivery. Super practical!'
        ),
        (
            'simona.v@balanceup.app',
            'mihai.radulescu@balanceup.app',
            'Want a realistic savings routine on a part-time student budget.',
            4.8,
            'Practical and realistic. Built my first 500 RON emergency fund in 2 months.'
        ),
        (
            'ioana.t@balanceup.app',
            'elena.dumitru@balanceup.app',
            'Need help building my first emergency buffer before exams.',
            4.9,
            'Clear, actionable advice. Worth every leu.'
        ),
        (
            'andrei.m@balanceup.app',
            'radu.ionescu@balanceup.app',
            'Auditing my fixed monthly expenses and credit installments.',
            5.0,
            'Helped me cut 220 RON/month from fixed subscriptions and map out a clear payoff plan.'
        )
) AS v(student_email, advisor_email, message, rating, comment)
JOIN users stu ON LOWER(stu.email) = v.student_email
JOIN users adv ON LOWER(adv.email) = v.advisor_email
WHERE NOT EXISTS (
    SELECT 1
    FROM consultation_requests cr
    WHERE cr.user_id = stu.id AND cr.moderator_id = adv.id
);

COMMIT;
