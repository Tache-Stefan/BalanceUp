-- Scenario demo accounts and mock data for BalanceUp presentations (S1-S6).
-- Runs automatically on fresh PostgreSQL volume initialization after 01_schema.sql and 02_seed.sql.
-- For existing database volumes (or to reset demo state), run:
--   docker compose exec backend python -m app.core.seed_scenarios --reset

BEGIN;

-- 1. Ensure extra scenario accounts exist (S1 starter, S6 suspended, S6 pending moderator)
INSERT INTO users (email, password_hash, display_name, role, is_active, current_streak_days, last_activity_date)
VALUES
    (
        'victor.stanescu@balanceup.app',
        '$2b$12$IMmMSG3df5J6M5bxumUvZe/cna3vlJZMa6dDH8V7jYYG6AWlrgvAC',
        'Victor Stanescu',
        'user',
        TRUE,
        0,
        NULL
    ),
    (
        'vlad.p@balanceup.app',
        '$2b$12$MM0Yt0.RvhqRkkYm4fMPeOP10j5GvOQQg8RxpCa0TJuSD.wORoLdu',
        'Vlad P.',
        'user',
        TRUE,
        0,
        NULL
    ),
    (
        'bogdan.k@balanceup.app',
        '$2b$12$MM0Yt0.RvhqRkkYm4fMPeOP10j5GvOQQg8RxpCa0TJuSD.wORoLdu',
        'Bogdan K.',
        'user',
        FALSE,
        2,
        CURRENT_DATE - 6
    )
ON CONFLICT (LOWER(email)) DO NOTHING;

-- 2. Pending moderator profile for Victor Stanescu (S6 step 3)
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
    plan_duration_value,
    plan_duration_unit,
    plan_highlights,
    is_listed,
    consultation_price,
    consultation_duration_min,
    availability_notes,
    verification_status
)
SELECT
    u.id,
    'Student Cashflow & Tax Advisor',
    'Part-Time Income & Tax Planning',
    3,
    'Helping working students organize freelance invoices, part-time paychecks, and monthly savings targets without stress.',
    'B.Sc. in Accounting & MIS (ASE Bucharest).',
    'CECCAR Certified Accountant #44821, Financial Mentor.',
    'Cashflow bucket planning and tax-buffer allocation.',
    'Part-Time Student Tax & Cashflow Kit',
    30,
    'days',
    '["Quarterly student income & freelance tax checklist", "Part-time contract & scholarship budgeting blueprint", "1-on-1 Q&A follow-up on expense optimization"]'::jsonb,
    TRUE,
    110.00,
    45,
    'Tue, Thu 17:00-20:00 EET',
    'pending'::verification_status
FROM users u
WHERE LOWER(u.email) = 'victor.stanescu@balanceup.app'
ON CONFLICT (user_id) DO NOTHING;

-- 3. Starter challenges (if not already present)
INSERT INTO challenges (
    created_by,
    title,
    description,
    category_id,
    max_amount,
    duration_days,
    available_from,
    available_until,
    points_reward,
    is_active
)
SELECT
    m.id,
    v.title,
    v.description,
    c.id,
    v.max_amount,
    v.duration_days,
    v.available_from,
    v.available_until,
    v.points_reward,
    v.is_active
FROM users m
CROSS JOIN (
    VALUES
        (
            '7 Days Without Food Delivery',
            'No food delivery expenses logged for 7 days. Cook at home and save!',
            'Food Delivery & Dining',
            0.00,
            7,
            CURRENT_DATE - 3,
            CURRENT_DATE + 14,
            20,
            TRUE
        ),
        (
            'Zero-Impulse Week',
            'Limit shopping expenses to zero non-essential items for 7 days.',
            'Shopping',
            0.00,
            7,
            CURRENT_DATE - 2,
            CURRENT_DATE + 14,
            20,
            TRUE
        ),
        (
            'Save 10% on Weekend Leisure',
            'Keep entertainment expenses under 100 RON over the next 3 days.',
            'Entertainment',
            100.00,
            3,
            CURRENT_DATE - 1,
            CURRENT_DATE + 10,
            20,
            TRUE
        ),
        (
            'Budget Guardian',
            'Stay under 3,000 RON total spending across all categories this month.',
            NULL,
            3000.00,
            30,
            CURRENT_DATE - 35,
            CURRENT_DATE - 4,
            50,
            FALSE
        )
) AS v(title, description, cat_name, max_amount, duration_days, available_from, available_until, points_reward, is_active)
LEFT JOIN categories c ON c.user_id IS NULL AND c.type = 'expense' AND LOWER(c.name) = LOWER(v.cat_name)
WHERE LOWER(m.email) = 'mihai.radulescu@balanceup.app'
  AND NOT EXISTS (
      SELECT 1 FROM challenges ch WHERE LOWER(ch.title) = LOWER(v.title)
  );

-- 4. Seed scenario transactions, budgets, goals, challenges, points, badges, and active plan
--    when the primary demo student (andrei.m) has no transactions yet.
DO $$
DECLARE
    v_andrei_id BIGINT;
    v_ioana_id BIGINT;
    v_simona_id BIGINT;
    v_bogdan_id BIGINT;
    v_elena_id BIGINT;

    v_m0 DATE := DATE_TRUNC('month', CURRENT_DATE)::DATE;
    v_m1 DATE := (DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '1 month')::DATE;
    v_m2 DATE := (DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '2 months')::DATE;
    v_m3 DATE := (DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '3 months')::DATE;
    v_m4 DATE := (DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '4 months')::DATE;

    v_cat_scholarship BIGINT;
    v_cat_allowance BIGINT;
    v_cat_freelance BIGINT;
    v_cat_housing BIGINT;
    v_cat_groceries BIGINT;
    v_cat_utilities BIGINT;
    v_cat_transport BIGINT;
    v_cat_entertainment BIGINT;
    v_cat_education BIGINT;
    v_cat_subscriptions BIGINT;
    v_cat_food_delivery BIGINT;
    v_cat_shopping BIGINT;

    v_ch_food BIGINT;
    v_ch_impulse BIGINT;
    v_ch_weekend BIGINT;
    v_ch_guardian BIGINT;

    v_uc_id BIGINT;
    v_cr_id BIGINT;
BEGIN
    SELECT id INTO v_andrei_id FROM users WHERE LOWER(email) = 'andrei.m@balanceup.app';
    SELECT id INTO v_ioana_id FROM users WHERE LOWER(email) = 'ioana.t@balanceup.app';
    SELECT id INTO v_simona_id FROM users WHERE LOWER(email) = 'simona.v@balanceup.app';
    SELECT id INTO v_bogdan_id FROM users WHERE LOWER(email) = 'bogdan.k@balanceup.app';
    SELECT id INTO v_elena_id FROM users WHERE LOWER(email) = 'elena.dumitru@balanceup.app';

    IF v_andrei_id IS NULL OR EXISTS (SELECT 1 FROM transactions WHERE user_id = v_andrei_id) THEN
        RETURN;
    END IF;

    SELECT id INTO v_cat_scholarship FROM categories WHERE user_id IS NULL AND name = 'Scholarship';
    SELECT id INTO v_cat_allowance FROM categories WHERE user_id IS NULL AND name = 'Allowance';
    SELECT id INTO v_cat_freelance FROM categories WHERE user_id IS NULL AND name = 'Freelance';
    SELECT id INTO v_cat_housing FROM categories WHERE user_id IS NULL AND name = 'Housing & Rent';
    SELECT id INTO v_cat_groceries FROM categories WHERE user_id IS NULL AND name = 'Groceries';
    SELECT id INTO v_cat_utilities FROM categories WHERE user_id IS NULL AND name = 'Utilities';
    SELECT id INTO v_cat_transport FROM categories WHERE user_id IS NULL AND name = 'Transportation';
    SELECT id INTO v_cat_entertainment FROM categories WHERE user_id IS NULL AND name = 'Entertainment';
    SELECT id INTO v_cat_education FROM categories WHERE user_id IS NULL AND name = 'Education';
    SELECT id INTO v_cat_subscriptions FROM categories WHERE user_id IS NULL AND name = 'Subscriptions';
    SELECT id INTO v_cat_food_delivery FROM categories WHERE user_id IS NULL AND name = 'Food Delivery & Dining';
    SELECT id INTO v_cat_shopping FROM categories WHERE user_id IS NULL AND name = 'Shopping';

    SELECT id INTO v_ch_food FROM challenges WHERE title = '7 Days Without Food Delivery' LIMIT 1;
    SELECT id INTO v_ch_impulse FROM challenges WHERE title = 'Zero-Impulse Week' LIMIT 1;
    SELECT id INTO v_ch_weekend FROM challenges WHERE title = 'Save 10% on Weekend Leisure' LIMIT 1;
    SELECT id INTO v_ch_guardian FROM challenges WHERE title = 'Budget Guardian' LIMIT 1;

    -- Andrei M. (S1, S2, S3, S4, S5)
    UPDATE users
    SET current_streak_days = 6, last_activity_date = CURRENT_DATE - 1
    WHERE id = v_andrei_id;

    INSERT INTO transactions (user_id, category_id, amount, transaction_date, description)
    VALUES
        (v_andrei_id, v_cat_scholarship, 1200.00, v_m4 + 4, 'University scholarship'),
        (v_andrei_id, v_cat_allowance, 1200.00, v_m4 + 6, 'Monthly family support'),
        (v_andrei_id, v_cat_housing, 850.00, v_m4 + 7, 'Student apartment rent'),
        (v_andrei_id, v_cat_groceries, 320.00, v_m4 + 14, 'Monthly groceries'),
        (v_andrei_id, v_cat_utilities, 170.00, v_m4 + 17, 'Internet, phone & power'),
        (v_andrei_id, v_cat_transport, 110.00, v_m4 + 19, 'Metro pass & rides'),
        (v_andrei_id, v_cat_entertainment, 100.00, v_m4 + 23, 'Concert & cinema'),
        (v_andrei_id, v_cat_scholarship, 1200.00, v_m3 + 4, 'University scholarship'),
        (v_andrei_id, v_cat_allowance, 1250.00, v_m3 + 6, 'Monthly family support'),
        (v_andrei_id, v_cat_housing, 850.00, v_m3 + 7, 'Student apartment rent'),
        (v_andrei_id, v_cat_groceries, 350.00, v_m3 + 13, 'Supermarket groceries'),
        (v_andrei_id, v_cat_utilities, 180.00, v_m3 + 17, 'Utilities & internet'),
        (v_andrei_id, v_cat_transport, 120.00, v_m3 + 20, 'Transit & train ticket'),
        (v_andrei_id, v_cat_entertainment, 120.00, v_m3 + 25, 'Weekend leisure'),
        (v_andrei_id, v_cat_scholarship, 1200.00, v_m2 + 4, 'University scholarship'),
        (v_andrei_id, v_cat_freelance, 1300.00, v_m2 + 9, 'React component freelance gig'),
        (v_andrei_id, v_cat_housing, 850.00, v_m2 + 7, 'Student apartment rent'),
        (v_andrei_id, v_cat_groceries, 290.00, v_m2 + 15, 'Kaufland & Lidl groceries'),
        (v_andrei_id, v_cat_utilities, 165.00, v_m2 + 17, 'Utilities bill'),
        (v_andrei_id, v_cat_transport, 95.00, v_m2 + 19, 'Metrorex student pass'),
        (v_andrei_id, v_cat_entertainment, 80.00, v_m2 + 22, 'Cinema & boardgames'),
        (v_andrei_id, v_cat_scholarship, 1200.00, v_m1 + 4, 'University scholarship'),
        (v_andrei_id, v_cat_allowance, 800.00, v_m1 + 6, 'Monthly family support'),
        (v_andrei_id, v_cat_freelance, 600.00, v_m1 + 11, 'UI design consulting'),
        (v_andrei_id, v_cat_housing, 850.00, v_m1 + 7, 'Student apartment rent'),
        (v_andrei_id, v_cat_groceries, 310.00, v_m1 + 14, 'Weekly groceries'),
        (v_andrei_id, v_cat_utilities, 175.00, v_m1 + 17, 'Electricity & Digi fiber'),
        (v_andrei_id, v_cat_transport, 100.00, v_m1 + 19, 'Student transit pass'),
        (v_andrei_id, v_cat_entertainment, 75.00, v_m1 + 24, 'Museum & coffee'),
        (v_andrei_id, v_cat_scholarship, 1200.00, GREATEST(v_m0, CURRENT_DATE - 12), 'Merit university scholarship'),
        (v_andrei_id, v_cat_allowance, 800.00, GREATEST(v_m0, CURRENT_DATE - 10), 'Monthly family support'),
        (v_andrei_id, v_cat_freelance, 650.00, GREATEST(v_m0, CURRENT_DATE - 4), 'Landing page UI freelance milestone'),
        (v_andrei_id, v_cat_housing, 850.00, GREATEST(v_m0, CURRENT_DATE - 11), 'Apartment rent'),
        (v_andrei_id, v_cat_groceries, 125.00, GREATEST(v_m0, CURRENT_DATE - 9), 'Kaufland groceries'),
        (v_andrei_id, v_cat_utilities, 180.00, GREATEST(v_m0, CURRENT_DATE - 8), 'Electricity & internet'),
        (v_andrei_id, v_cat_entertainment, 60.00, GREATEST(v_m0, CURRENT_DATE - 7), 'Cinema with friends'),
        (v_andrei_id, v_cat_transport, 95.00, GREATEST(v_m0, CURRENT_DATE - 6), 'Metrorex student pass'),
        (v_andrei_id, v_cat_groceries, 115.00, GREATEST(v_m0, CURRENT_DATE - 5), 'Mega Image essentials'),
        (v_andrei_id, v_cat_education, 110.00, GREATEST(v_m0, CURRENT_DATE - 3), 'Algorithms textbook'),
        (v_andrei_id, v_cat_subscriptions, 45.00, GREATEST(v_m0, CURRENT_DATE - 2), 'Spotify & cloud storage'),
        (v_andrei_id, v_cat_groceries, 100.00, GREATEST(v_m0, CURRENT_DATE - 1), 'Lidl fresh produce');

    INSERT INTO monthly_budgets (user_id, category_id, month, limit_amount, alert_threshold_pct)
    VALUES
        (v_andrei_id, v_cat_groceries, DATE '2000-01-01', 400.00, 80),
        (v_andrei_id, v_cat_utilities, DATE '2000-01-01', 250.00, 80),
        (v_andrei_id, v_cat_transport, DATE '2000-01-01', 150.00, 80),
        (v_andrei_id, v_cat_entertainment, DATE '2000-01-01', 150.00, 80)
    ON CONFLICT (user_id, category_id, month) DO NOTHING;

    INSERT INTO savings_goals (user_id, name, target_amount, saved_amount, deadline, status)
    VALUES
        (v_andrei_id, 'Emergency Buffer', 1500.00, 950.00, CURRENT_DATE + 60, 'active'),
        (v_andrei_id, 'Summer Tech Laptop', 3200.00, 1200.00, CURRENT_DATE + 150, 'active'),
        (v_andrei_id, 'Exam Semester Books', 300.00, 300.00, CURRENT_DATE - 10, 'achieved');

    IF v_ch_food IS NOT NULL THEN
        INSERT INTO user_challenges (user_id, challenge_id, started_at, ends_at, status)
        VALUES (v_andrei_id, v_ch_food, NOW() - INTERVAL '2 days', NOW() + INTERVAL '5 days', 'active')
        ON CONFLICT (user_id, challenge_id) DO NOTHING;
    END IF;

    IF v_ch_guardian IS NOT NULL THEN
        INSERT INTO user_challenges (user_id, challenge_id, started_at, ends_at, status, finished_at)
        VALUES (
            v_andrei_id,
            v_ch_guardian,
            NOW() - INTERVAL '34 days',
            NOW() - INTERVAL '4 days',
            'completed',
            NOW() - INTERVAL '4 days'
        )
        ON CONFLICT (user_id, challenge_id) DO NOTHING
        RETURNING id INTO v_uc_id;

        IF v_uc_id IS NOT NULL THEN
            INSERT INTO points_ledger (user_id, points_delta, reason, user_challenge_id, note)
            VALUES (v_andrei_id, 50, 'challenge_completed', v_uc_id, 'Completed challenge: Budget Guardian')
            ON CONFLICT DO NOTHING;
        END IF;
    END IF;

    INSERT INTO points_ledger (user_id, points_delta, reason, period_month, note)
    VALUES
        (v_andrei_id, 50, 'monthly_budget', v_m2, 'Monthly budget routine completed'),
        (v_andrei_id, 50, 'monthly_budget', v_m1, 'Monthly budget routine completed')
    ON CONFLICT DO NOTHING;

    INSERT INTO user_badges (user_id, badge_id)
    SELECT v_andrei_id, b.id
    FROM badges b
    WHERE b.name IN ('Novice Saver', 'First Quest Complete')
    ON CONFLICT DO NOTHING;

    -- Ioana T. (S2 exceeded budget, S4 failed challenge)
    IF v_ioana_id IS NOT NULL THEN
        UPDATE users
        SET current_streak_days = 3, last_activity_date = CURRENT_DATE - 1
        WHERE id = v_ioana_id;

        INSERT INTO transactions (user_id, category_id, amount, transaction_date, description)
        VALUES
            (v_ioana_id, v_cat_scholarship, 1000.00, v_m1 + 4, 'University scholarship'),
            (v_ioana_id, v_cat_allowance, 400.00, v_m1 + 7, 'Family allowance'),
            (v_ioana_id, v_cat_housing, 420.00, v_m1 + 8, 'Dorm fee'),
            (v_ioana_id, v_cat_groceries, 310.00, v_m1 + 13, 'Carrefour & Lidl'),
            (v_ioana_id, v_cat_food_delivery, 160.00, v_m1 + 18, 'Coffee & lunch'),
            (v_ioana_id, v_cat_transport, 90.00, v_m1 + 21, 'Student transit card'),
            (v_ioana_id, v_cat_scholarship, 1000.00, GREATEST(v_m0, CURRENT_DATE - 11), 'Merit scholarship'),
            (v_ioana_id, v_cat_allowance, 500.00, GREATEST(v_m0, CURRENT_DATE - 9), 'Family allowance'),
            (v_ioana_id, v_cat_housing, 420.00, GREATEST(v_m0, CURRENT_DATE - 10), 'Dorm room fee'),
            (v_ioana_id, v_cat_groceries, 160.00, GREATEST(v_m0, CURRENT_DATE - 8), 'Carrefour groceries'),
            (v_ioana_id, v_cat_groceries, 120.00, GREATEST(v_m0, CURRENT_DATE - 4), 'Profi essentials'),
            (v_ioana_id, v_cat_food_delivery, 95.00, GREATEST(v_m0, CURRENT_DATE - 5), 'Tazz sushi order'),
            (v_ioana_id, v_cat_transport, 75.00, GREATEST(v_m0, CURRENT_DATE - 3), 'Student transit card'),
            (v_ioana_id, v_cat_food_delivery, 80.00, GREATEST(v_m0, CURRENT_DATE - 1), 'Glovo late-night burger'),
            (v_ioana_id, v_cat_food_delivery, 70.00, GREATEST(v_m0, CURRENT_DATE - 1), 'Bolt Food weekend lunch');

        INSERT INTO monthly_budgets (user_id, category_id, month, limit_amount, alert_threshold_pct)
        VALUES
            (v_ioana_id, v_cat_food_delivery, DATE '2000-01-01', 200.00, 80),
            (v_ioana_id, v_cat_groceries, DATE '2000-01-01', 350.00, 80),
            (v_ioana_id, v_cat_transport, DATE '2000-01-01', 150.00, 80)
        ON CONFLICT (user_id, category_id, month) DO NOTHING;

        INSERT INTO savings_goals (user_id, name, target_amount, saved_amount, deadline, status)
        VALUES (v_ioana_id, 'City Break in Vienna', 1200.00, 400.00, CURRENT_DATE + 90, 'active');

        IF v_ch_food IS NOT NULL THEN
            INSERT INTO user_challenges (user_id, challenge_id, started_at, ends_at, status, finished_at)
            VALUES (
                v_ioana_id,
                v_ch_food,
                NOW() - INTERVAL '2 days',
                NOW() + INTERVAL '5 days',
                'failed',
                NOW() - INTERVAL '1 day'
            )
            ON CONFLICT (user_id, challenge_id) DO NOTHING;
        END IF;

        INSERT INTO points_ledger (user_id, points_delta, reason, period_month, note)
        VALUES (v_ioana_id, 50, 'monthly_budget', v_m1, 'Monthly budget routine completed')
        ON CONFLICT DO NOTHING;
    END IF;

    -- Simona V. (S3 gamification milestone champion, S5 active advisor plan)
    IF v_simona_id IS NOT NULL THEN
        UPDATE users
        SET current_streak_days = 14, last_activity_date = CURRENT_DATE
        WHERE id = v_simona_id;

        INSERT INTO transactions (user_id, category_id, amount, transaction_date, description)
        VALUES
            (v_simona_id, v_cat_scholarship, 1200.00, v_m4 + 4, 'University scholarship'),
            (v_simona_id, v_cat_freelance, 1000.00, v_m4 + 9, 'Part-time tutoring'),
            (v_simona_id, v_cat_housing, 650.00, v_m4 + 6, 'Shared flat rent'),
            (v_simona_id, v_cat_groceries, 280.00, v_m4 + 13, 'Weekly groceries'),
            (v_simona_id, v_cat_utilities, 130.00, v_m4 + 17, 'Shared utilities'),
            (v_simona_id, v_cat_transport, 80.00, v_m4 + 19, 'Transit pass'),
            (v_simona_id, v_cat_entertainment, 70.00, v_m4 + 23, 'Theater & books'),
            (v_simona_id, v_cat_scholarship, 1200.00, v_m3 + 4, 'University scholarship'),
            (v_simona_id, v_cat_freelance, 1000.00, v_m3 + 9, 'Part-time tutoring'),
            (v_simona_id, v_cat_housing, 650.00, v_m3 + 6, 'Shared flat rent'),
            (v_simona_id, v_cat_groceries, 280.00, v_m3 + 13, 'Weekly groceries'),
            (v_simona_id, v_cat_utilities, 130.00, v_m3 + 17, 'Shared utilities'),
            (v_simona_id, v_cat_transport, 80.00, v_m3 + 19, 'Transit pass'),
            (v_simona_id, v_cat_entertainment, 70.00, v_m3 + 23, 'Theater & books'),
            (v_simona_id, v_cat_scholarship, 1200.00, v_m2 + 4, 'University scholarship'),
            (v_simona_id, v_cat_freelance, 1000.00, v_m2 + 9, 'Part-time tutoring'),
            (v_simona_id, v_cat_housing, 650.00, v_m2 + 6, 'Shared flat rent'),
            (v_simona_id, v_cat_groceries, 280.00, v_m2 + 13, 'Weekly groceries'),
            (v_simona_id, v_cat_utilities, 130.00, v_m2 + 17, 'Shared utilities'),
            (v_simona_id, v_cat_transport, 80.00, v_m2 + 19, 'Transit pass'),
            (v_simona_id, v_cat_entertainment, 70.00, v_m2 + 23, 'Theater & books'),
            (v_simona_id, v_cat_scholarship, 1200.00, v_m1 + 4, 'University scholarship'),
            (v_simona_id, v_cat_freelance, 1000.00, v_m1 + 9, 'Part-time tutoring'),
            (v_simona_id, v_cat_housing, 650.00, v_m1 + 6, 'Shared flat rent'),
            (v_simona_id, v_cat_groceries, 280.00, v_m1 + 13, 'Weekly groceries'),
            (v_simona_id, v_cat_utilities, 130.00, v_m1 + 17, 'Shared utilities'),
            (v_simona_id, v_cat_transport, 80.00, v_m1 + 19, 'Transit pass'),
            (v_simona_id, v_cat_entertainment, 70.00, v_m1 + 23, 'Theater & books'),
            (v_simona_id, v_cat_scholarship, 1200.00, GREATEST(v_m0, CURRENT_DATE - 10), 'University scholarship'),
            (v_simona_id, v_cat_freelance, 1000.00, GREATEST(v_m0, CURRENT_DATE - 7), 'Math tutoring'),
            (v_simona_id, v_cat_housing, 650.00, GREATEST(v_m0, CURRENT_DATE - 9), 'Shared apartment rent'),
            (v_simona_id, v_cat_groceries, 260.00, GREATEST(v_m0, CURRENT_DATE - 5), 'Mega Image & Lidl'),
            (v_simona_id, v_cat_utilities, 120.00, GREATEST(v_m0, CURRENT_DATE - 4), 'Utilities share'),
            (v_simona_id, v_cat_transport, 75.00, GREATEST(v_m0, CURRENT_DATE - 3), 'Metrorex pass'),
            (v_simona_id, v_cat_entertainment, 45.00, CURRENT_DATE, 'Indie cinema ticket');

        INSERT INTO monthly_budgets (user_id, category_id, month, limit_amount, alert_threshold_pct)
        VALUES
            (v_simona_id, v_cat_groceries, DATE '2000-01-01', 450.00, 80),
            (v_simona_id, v_cat_utilities, DATE '2000-01-01', 200.00, 80),
            (v_simona_id, v_cat_entertainment, DATE '2000-01-01', 150.00, 80),
            (v_simona_id, v_cat_transport, DATE '2000-01-01', 150.00, 80)
        ON CONFLICT (user_id, category_id, month) DO NOTHING;

        INSERT INTO savings_goals (user_id, name, target_amount, saved_amount, deadline, status)
        VALUES (v_simona_id, 'Erasmus Semester Fund', 5000.00, 3100.00, CURRENT_DATE + 180, 'active');

        IF v_ch_impulse IS NOT NULL THEN
            INSERT INTO user_challenges (user_id, challenge_id, started_at, ends_at, status)
            VALUES (v_simona_id, v_ch_impulse, NOW() - INTERVAL '2 days', NOW() + INTERVAL '5 days', 'active')
            ON CONFLICT (user_id, challenge_id) DO NOTHING;
        END IF;

        IF v_ch_weekend IS NOT NULL THEN
            INSERT INTO user_challenges (user_id, challenge_id, started_at, ends_at, status)
            VALUES (v_simona_id, v_ch_weekend, NOW() - INTERVAL '1 day', NOW() + INTERVAL '2 days', 'active')
            ON CONFLICT (user_id, challenge_id) DO NOTHING;
        END IF;

        IF v_ch_guardian IS NOT NULL THEN
            INSERT INTO user_challenges (user_id, challenge_id, started_at, ends_at, status, finished_at)
            VALUES (
                v_simona_id,
                v_ch_guardian,
                NOW() - INTERVAL '34 days',
                NOW() - INTERVAL '4 days',
                'completed',
                NOW() - INTERVAL '4 days'
            )
            ON CONFLICT (user_id, challenge_id) DO NOTHING
            RETURNING id INTO v_uc_id;

            IF v_uc_id IS NOT NULL THEN
                INSERT INTO points_ledger (user_id, points_delta, reason, user_challenge_id, note)
                VALUES (v_simona_id, 50, 'challenge_completed', v_uc_id, 'Completed challenge: Budget Guardian')
                ON CONFLICT DO NOTHING;
            END IF;
        END IF;

        INSERT INTO points_ledger (user_id, points_delta, reason, period_month, note)
        VALUES
            (v_simona_id, 50, 'monthly_budget', v_m4, 'Monthly budget routine completed'),
            (v_simona_id, 50, 'monthly_budget', v_m3, 'Monthly budget routine completed'),
            (v_simona_id, 50, 'monthly_budget', v_m2, 'Monthly budget routine completed'),
            (v_simona_id, 50, 'monthly_budget', v_m1, 'Monthly budget routine completed')
        ON CONFLICT DO NOTHING;

        INSERT INTO points_ledger (user_id, points_delta, reason, note)
        VALUES (v_simona_id, 30, 'admin_adjustment', '14-day consistency milestone bonus');

        INSERT INTO user_badges (user_id, badge_id)
        SELECT v_simona_id, b.id
        FROM badges b
        WHERE b.name IN ('Novice Saver', '7-Day Streak', 'First Quest Complete')
        ON CONFLICT DO NOTHING;

        IF v_elena_id IS NOT NULL AND NOT EXISTS (
            SELECT 1
            FROM consultation_requests cr
            WHERE cr.user_id = v_simona_id
              AND cr.moderator_id = v_elena_id
              AND cr.status = 'confirmed'
        ) THEN
            INSERT INTO consultation_requests (
                user_id,
                moderator_id,
                message,
                status,
                user_contact,
                moderator_contact,
                responded_at,
                plan_title_snapshot,
                plan_highlights_snapshot,
                plan_price_snapshot,
                plan_currency_snapshot,
                plan_duration_value_snapshot,
                plan_duration_unit_snapshot,
                starts_at,
                ends_at
            )
            VALUES (
                v_simona_id,
                v_elena_id,
                'Building my Erasmus emergency buffer with automated monthly splits.',
                'confirmed',
                'simona.v@balanceup.app',
                'elena.dumitru@balanceup.app',
                NOW() - INTERVAL '5 days',
                'Fast Emergency Buffer Roadmap',
                '["Custom 1,000-2,500 RON emergency buffer timeline tailored to your cash flow", "Subscription and recurring-expense audit to free up monthly savings", "Automated savings split blueprint and milestone review session"]'::jsonb,
                120.00,
                'RON',
                30,
                'days',
                NOW() - INTERVAL '5 days',
                NOW() + INTERVAL '25 days'
            )
            RETURNING id INTO v_cr_id;

            INSERT INTO payments (
                consultation_request_id,
                provider,
                provider_payment_id,
                amount,
                currency,
                status,
                paid_at
            )
            VALUES (
                v_cr_id,
                'mock_stripe',
                'mock_active_seed_' || v_cr_id,
                120.00,
                'RON',
                'succeeded',
                NOW() - INTERVAL '5 days'
            );
        END IF;
    END IF;

    -- Bogdan K. (S6 suspended account)
    IF v_bogdan_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM transactions WHERE user_id = v_bogdan_id
    ) THEN
        INSERT INTO transactions (user_id, category_id, amount, transaction_date, description)
        VALUES
            (v_bogdan_id, v_cat_allowance, 600.00, GREATEST(v_m0, CURRENT_DATE - 9), 'Monthly allowance'),
            (v_bogdan_id, v_cat_shopping, 145.00, GREATEST(v_m0, CURRENT_DATE - 7), 'Online order');
    END IF;
END $$;

COMMIT;
