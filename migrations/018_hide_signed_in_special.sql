delete from policies
where title = 'Christmas Special'
   or category = 'Promotions'
   or summary ilike '%50% off%'
   or body ilike '%50% off%';
