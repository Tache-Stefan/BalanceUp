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

COMMIT;
