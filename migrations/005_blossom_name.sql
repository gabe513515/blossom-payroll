update employees
set email = replace(email, '@cedarandco.example', '@blossompayroll.example')
where email like '%@cedarandco.example';

update policies
set summary = replace(summary, 'Cedar & Co.', 'Blossom Payroll Services'),
    body = replace(body, 'Cedar & Co.', 'Blossom Payroll Services'),
    updated_at = now()
where summary like '%Cedar & Co.%' or body like '%Cedar & Co.%';

update benefits
set summary = replace(summary, 'Cedar', 'Blossom'),
    details = replace(details, 'Cedar', 'Blossom'),
    employer_paid = replace(employer_paid, 'Cedar', 'Blossom')
where summary like '%Cedar%' or details like '%Cedar%' or employer_paid like '%Cedar%';

update onboarding_tasks
set detail = replace(detail, 'Cedar', 'Blossom')
where detail like '%Cedar%';
