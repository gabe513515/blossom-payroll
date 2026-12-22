-- Seed data for Blossom Payroll Services Sample staff, shifts, timesheets, and policies.

insert into departments (id, name, color, sort_order) values
  (1, 'Management', '#1f4d45', 1),
  (2, 'Front of House', '#c4622d', 2),
  (3, 'Kitchen', '#2f6b4f', 3),
  (4, 'Bar', '#6b4c7a', 4);
select setval('departments_id_seq', 4);

insert into employees (id, first_name, last_name, role, department_id, pay_rate, phone, email, hire_date, status) values
  (1, 'Elena', 'Vasquez', 'General Manager', 1, 32, '415-555-0142', 'elena.vasquez@blossompayroll.example', '2019-03-12', 'active'),
  (2, 'Marcus', 'Chen', 'Assistant Manager', 1, 26.5, '415-555-0198', 'marcus.chen@blossompayroll.example', '2021-06-01', 'active'),
  (3, 'Priya', 'Shah', 'Shift Lead', 2, 19.5, '415-555-0116', 'priya.shah@blossompayroll.example', '2022-01-18', 'active'),
  (4, 'Jordan', 'Hale', 'Server', 2, 15, '415-555-0174', 'jordan.hale@blossompayroll.example', '2023-04-09', 'active'),
  (5, 'Amara', 'Okonkwo', 'Server', 2, 15.25, '415-555-0133', 'amara.okonkwo@blossompayroll.example', '2023-09-22', 'active'),
  (6, 'Luis', 'Romero', 'Host', 2, 14.5, '415-555-0161', 'luis.romero@blossompayroll.example', '2024-02-05', 'active'),
  (7, 'Nina', 'Petrov', 'Server', 2, 15, '415-555-0187', 'nina.petrov@blossompayroll.example', '2024-08-14', 'on_leave'),
  (8, 'Samuel', 'Ortiz', 'Head Chef', 3, 28, '415-555-0104', 'samuel.ortiz@blossompayroll.example', '2020-11-03', 'active'),
  (9, 'Hana', 'Kim', 'Line Cook', 3, 18, '415-555-0129', 'hana.kim@blossompayroll.example', '2022-07-11', 'active'),
  (10, 'Diego', 'Alvarez', 'Line Cook', 3, 17.5, '415-555-0155', 'diego.alvarez@blossompayroll.example', '2023-12-02', 'active'),
  (11, 'Grace', 'Whitfield', 'Prep Cook', 3, 16, '415-555-0180', 'grace.whitfield@blossompayroll.example', '2025-01-20', 'active'),
  (12, 'Theo', 'Brennan', 'Bartender', 4, 16.75, '415-555-0148', 'theo.brennan@blossompayroll.example', '2022-10-30', 'active');
select setval('employees_id_seq', 12);

insert into shifts (id, employee_id, department_id, shift_date, start_time, end_time, notes) values
  (1, 1, 1, '2026-12-14', '08:00', '16:30', ''),
  (2, 3, 2, '2026-12-14', '11:00', '21:30', ''),
  (3, 5, 2, '2026-12-14', '07:00', '15:00', ''),
  (4, 8, 3, '2026-12-14', '14:00', '22:00', ''),
  (5, 9, 3, '2026-12-14', '06:30', '15:00', ''),
  (6, 10, 3, '2026-12-14', '14:00', '22:00', ''),
  (7, 11, 3, '2026-12-14', '06:30', '14:30', ''),
  (8, 12, 4, '2026-12-14', '16:00', '22:30', ''),
  (9, 1, 1, '2026-12-15', '08:00', '16:30', ''),
  (10, 2, 1, '2026-12-15', '14:00', '22:00', ''),
  (11, 3, 2, '2026-12-15', '11:00', '21:30', ''),
  (12, 4, 2, '2026-12-15', '15:00', '22:00', ''),
  (13, 5, 2, '2026-12-15', '07:00', '15:00', ''),
  (14, 6, 2, '2026-12-15', '11:00', '21:30', ''),
  (15, 8, 3, '2026-12-15', '14:00', '22:00', ''),
  (16, 9, 3, '2026-12-15', '06:30', '15:00', ''),
  (17, 10, 3, '2026-12-15', '14:00', '22:00', ''),
  (18, 11, 3, '2026-12-15', '06:30', '14:30', ''),
  (19, 12, 4, '2026-12-15', '16:00', '22:30', ''),
  (20, 1, 1, '2026-12-16', '08:00', '16:30', ''),
  (21, 2, 1, '2026-12-16', '14:00', '22:00', ''),
  (22, 3, 2, '2026-12-16', '11:00', '21:30', ''),
  (23, 4, 2, '2026-12-16', '15:00', '22:00', ''),
  (24, 5, 2, '2026-12-16', '07:00', '15:00', ''),
  (25, 8, 3, '2026-12-16', '14:00', '22:00', ''),
  (26, 9, 3, '2026-12-16', '06:30', '15:00', ''),
  (27, 10, 3, '2026-12-16', '14:00', '22:00', ''),
  (28, 11, 3, '2026-12-16', '06:30', '14:30', ''),
  (29, 12, 4, '2026-12-16', '16:00', '22:30', ''),
  (30, 1, 1, '2026-12-17', '08:00', '16:30', ''),
  (31, 2, 1, '2026-12-17', '14:00', '22:00', ''),
  (32, 3, 2, '2026-12-17', '11:00', '21:30', ''),
  (33, 4, 2, '2026-12-17', '15:00', '22:00', ''),
  (34, 5, 2, '2026-12-17', '07:00', '15:00', ''),
  (35, 6, 2, '2026-12-17', '11:00', '21:30', ''),
  (36, 8, 3, '2026-12-17', '14:00', '22:00', ''),
  (37, 9, 3, '2026-12-17', '06:30', '15:00', ''),
  (38, 11, 3, '2026-12-17', '06:30', '14:30', ''),
  (39, 12, 4, '2026-12-17', '16:00', '22:30', ''),
  (40, 1, 1, '2026-12-18', '08:00', '16:30', ''),
  (41, 2, 1, '2026-12-18', '14:00', '22:00', ''),
  (42, 3, 2, '2026-12-18', '11:00', '21:30', ''),
  (43, 4, 2, '2026-12-18', '15:00', '22:00', ''),
  (44, 5, 2, '2026-12-18', '07:00', '15:00', ''),
  (45, 6, 2, '2026-12-18', '11:00', '21:30', ''),
  (46, 8, 3, '2026-12-18', '14:00', '22:00', ''),
  (47, 9, 3, '2026-12-18', '06:30', '15:00', ''),
  (48, 10, 3, '2026-12-18', '14:00', '22:00', ''),
  (49, 11, 3, '2026-12-18', '06:30', '14:30', ''),
  (50, 12, 4, '2026-12-18', '16:00', '22:30', ''),
  (51, 2, 1, '2026-12-19', '10:00', '18:00', ''),
  (52, 3, 2, '2026-12-19', '11:00', '21:30', ''),
  (53, 4, 2, '2026-12-19', '15:00', '22:00', ''),
  (54, 6, 2, '2026-12-19', '11:00', '21:30', ''),
  (55, 8, 3, '2026-12-19', '14:00', '22:00', ''),
  (56, 9, 3, '2026-12-19', '06:30', '15:00', ''),
  (57, 10, 3, '2026-12-19', '14:00', '22:00', ''),
  (58, 12, 4, '2026-12-19', '16:00', '22:30', ''),
  (59, 2, 1, '2026-12-20', '10:00', '18:00', ''),
  (60, 4, 2, '2026-12-20', '15:00', '22:00', ''),
  (61, 5, 2, '2026-12-20', '07:00', '15:00', ''),
  (62, 6, 2, '2026-12-20', '11:00', '21:30', ''),
  (63, 8, 3, '2026-12-20', '14:00', '22:00', ''),
  (64, 10, 3, '2026-12-20', '14:00', '22:00', ''),
  (65, 12, 4, '2026-12-20', '16:00', '22:30', ''),
  (66, 1, 1, '2026-12-21', '08:00', '16:30', ''),
  (67, 3, 2, '2026-12-21', '11:00', '21:30', ''),
  (68, 4, 2, '2026-12-21', '15:00', '22:00', ''),
  (69, 5, 2, '2026-12-21', '07:00', '15:00', ''),
  (70, 8, 3, '2026-12-21', '14:00', '22:00', ''),
  (71, 9, 3, '2026-12-21', '06:30', '15:00', ''),
  (72, 10, 3, '2026-12-21', '14:00', '22:00', ''),
  (73, 11, 3, '2026-12-21', '06:30', '14:30', ''),
  (74, 12, 4, '2026-12-21', '16:00', '22:30', ''),
  (75, 1, 1, '2026-12-22', '08:00', '16:30', ''),
  (76, 2, 1, '2026-12-22', '14:00', '22:00', ''),
  (77, 3, 2, '2026-12-22', '11:00', '21:30', ''),
  (78, 4, 2, '2026-12-22', '15:00', '22:00', ''),
  (79, 5, 2, '2026-12-22', '07:00', '15:00', ''),
  (80, 6, 2, '2026-12-22', '11:00', '21:30', ''),
  (81, 8, 3, '2026-12-22', '14:00', '22:00', ''),
  (82, 9, 3, '2026-12-22', '06:30', '15:00', ''),
  (83, 10, 3, '2026-12-22', '14:00', '22:00', ''),
  (84, 11, 3, '2026-12-22', '06:30', '14:30', ''),
  (85, 12, 4, '2026-12-22', '16:00', '22:30', ''),
  (86, 1, 1, '2026-12-23', '08:00', '16:30', ''),
  (87, 2, 1, '2026-12-23', '14:00', '22:00', ''),
  (88, 3, 2, '2026-12-23', '11:00', '21:30', ''),
  (89, 4, 2, '2026-12-23', '15:00', '22:00', ''),
  (90, 5, 2, '2026-12-23', '07:00', '15:00', ''),
  (91, 8, 3, '2026-12-23', '14:00', '22:00', ''),
  (92, 9, 3, '2026-12-23', '06:30', '15:00', ''),
  (93, 10, 3, '2026-12-23', '14:00', '22:00', ''),
  (94, 11, 3, '2026-12-23', '06:30', '14:30', ''),
  (95, 12, 4, '2026-12-23', '16:00', '22:30', ''),
  (96, 1, 1, '2026-12-24', '08:00', '16:30', ''),
  (97, 2, 1, '2026-12-24', '14:00', '22:00', ''),
  (98, 3, 2, '2026-12-24', '11:00', '21:30', ''),
  (99, 4, 2, '2026-12-24', '15:00', '22:00', ''),
  (100, 5, 2, '2026-12-24', '07:00', '15:00', ''),
  (101, 6, 2, '2026-12-24', '11:00', '21:30', ''),
  (102, 8, 3, '2026-12-24', '14:00', '22:00', ''),
  (103, 9, 3, '2026-12-24', '06:30', '15:00', ''),
  (104, 11, 3, '2026-12-24', '06:30', '14:30', ''),
  (105, 12, 4, '2026-12-24', '16:00', '22:30', ''),
  (106, 1, 1, '2026-12-25', '08:00', '16:30', ''),
  (107, 2, 1, '2026-12-25', '14:00', '22:00', ''),
  (108, 3, 2, '2026-12-25', '11:00', '21:30', ''),
  (109, 4, 2, '2026-12-25', '15:00', '22:00', ''),
  (110, 5, 2, '2026-12-25', '07:00', '15:00', ''),
  (111, 6, 2, '2026-12-25', '11:00', '21:30', ''),
  (112, 8, 3, '2026-12-25', '14:00', '22:00', ''),
  (113, 9, 3, '2026-12-25', '06:30', '15:00', ''),
  (114, 10, 3, '2026-12-25', '14:00', '22:00', ''),
  (115, 11, 3, '2026-12-25', '06:30', '14:30', ''),
  (116, 12, 4, '2026-12-25', '16:00', '22:30', ''),
  (117, 2, 1, '2026-12-26', '10:00', '18:00', ''),
  (118, 3, 2, '2026-12-26', '11:00', '21:30', 'Covering the holiday brunch rush'),
  (119, 4, 2, '2026-12-26', '15:00', '22:00', ''),
  (120, 6, 2, '2026-12-26', '11:00', '21:30', ''),
  (121, 8, 3, '2026-12-26', '14:00', '22:00', ''),
  (122, 9, 3, '2026-12-26', '06:30', '15:00', ''),
  (123, 10, 3, '2026-12-26', '14:00', '22:00', ''),
  (124, 12, 4, '2026-12-26', '16:00', '22:30', ''),
  (125, 2, 1, '2026-12-27', '10:00', '18:00', ''),
  (126, 4, 2, '2026-12-27', '15:00', '22:00', ''),
  (127, 5, 2, '2026-12-27', '07:00', '15:00', ''),
  (128, 6, 2, '2026-12-27', '11:00', '21:30', ''),
  (129, 8, 3, '2026-12-27', '14:00', '22:00', ''),
  (130, 10, 3, '2026-12-27', '14:00', '22:00', '');
select setval('shifts_id_seq', 130);

insert into timesheets (id, employee_id, work_date, clock_in, clock_out, break_minutes, status, manager_note, shift_id) values
  (1, 1, '2026-12-14', '08:00', '16:30', 30, 'approved', '', 1),
  (2, 3, '2026-12-14', '11:04', '21:30', 30, 'approved', '', 2),
  (3, 5, '2026-12-14', '07:00', '15:00', 30, 'approved', '', 3),
  (4, 8, '2026-12-14', '14:00', '22:00', 30, 'approved', '', 4),
  (5, 9, '2026-12-14', '06:34', '15:20', 30, 'approved', '', 5),
  (6, 10, '2026-12-14', '14:00', '22:00', 30, 'approved', '', 6),
  (7, 11, '2026-12-14', '06:30', '14:30', 30, 'approved', '', 7),
  (8, 12, '2026-12-14', '16:04', '22:30', 30, 'approved', '', 8),
  (9, 1, '2026-12-15', '08:00', '16:30', 30, 'approved', '', 9),
  (10, 2, '2026-12-15', '14:00', '22:00', 30, 'approved', '', 10),
  (11, 3, '2026-12-15', '11:04', '21:30', 30, 'approved', '', 11),
  (12, 4, '2026-12-15', '15:00', '22:00', 30, 'approved', '', 12),
  (13, 5, '2026-12-15', '07:00', '15:00', 30, 'approved', '', 13),
  (14, 6, '2026-12-15', '11:04', '21:30', 30, 'approved', '', 14),
  (15, 8, '2026-12-15', '14:00', '22:00', 30, 'approved', '', 15),
  (16, 9, '2026-12-15', '06:34', '15:20', 30, 'approved', '', 16),
  (17, 10, '2026-12-15', '14:00', '22:00', 30, 'approved', '', 17),
  (18, 11, '2026-12-15', '06:30', '14:30', 30, 'approved', '', 18),
  (19, 12, '2026-12-15', '16:04', '22:30', 30, 'approved', '', 19),
  (20, 1, '2026-12-16', '08:00', '16:30', 30, 'approved', '', 20),
  (21, 2, '2026-12-16', '14:00', '22:00', 30, 'approved', '', 21),
  (22, 3, '2026-12-16', '11:04', '21:30', 30, 'approved', '', 22),
  (23, 4, '2026-12-16', '15:00', '22:00', 30, 'approved', '', 23),
  (24, 5, '2026-12-16', '07:00', '15:00', 30, 'approved', '', 24),
  (25, 8, '2026-12-16', '14:00', '22:00', 30, 'approved', '', 25),
  (26, 9, '2026-12-16', '06:34', '15:20', 30, 'approved', '', 26),
  (27, 10, '2026-12-16', '14:00', '22:00', 30, 'approved', '', 27),
  (28, 11, '2026-12-16', '06:30', '14:30', 30, 'approved', '', 28),
  (29, 12, '2026-12-16', '16:04', '22:30', 30, 'approved', '', 29),
  (30, 1, '2026-12-17', '08:00', '16:30', 30, 'approved', '', 30),
  (31, 2, '2026-12-17', '14:00', '22:00', 30, 'approved', '', 31),
  (32, 3, '2026-12-17', '11:04', '21:30', 30, 'approved', '', 32),
  (33, 4, '2026-12-17', '15:00', '22:00', 30, 'approved', '', 33),
  (34, 5, '2026-12-17', '07:00', '15:00', 30, 'approved', '', 34),
  (35, 6, '2026-12-17', '11:04', '21:30', 30, 'approved', '', 35),
  (36, 8, '2026-12-17', '14:00', '22:00', 30, 'approved', '', 36),
  (37, 9, '2026-12-17', '06:34', '15:20', 30, 'approved', '', 37),
  (38, 11, '2026-12-17', '06:30', '14:30', 30, 'approved', '', 38),
  (39, 12, '2026-12-17', '16:04', '22:30', 30, 'approved', '', 39),
  (40, 1, '2026-12-18', '08:00', '16:30', 30, 'approved', '', 40),
  (41, 2, '2026-12-18', '14:00', '22:00', 30, 'approved', '', 41),
  (42, 3, '2026-12-18', '11:04', '21:30', 30, 'approved', '', 42),
  (43, 4, '2026-12-18', '15:00', '22:35', 30, 'flagged', 'Stayed through a late close. Confirm the extra 35 minutes before payroll.', 43),
  (44, 5, '2026-12-18', '07:00', '15:00', 30, 'approved', '', 44),
  (45, 6, '2026-12-18', '11:04', '21:30', 30, 'approved', '', 45),
  (46, 8, '2026-12-18', '14:00', '22:00', 30, 'approved', '', 46),
  (47, 9, '2026-12-18', '06:34', '15:20', 30, 'approved', '', 47),
  (48, 10, '2026-12-18', '14:00', '22:00', 30, 'approved', '', 48),
  (49, 11, '2026-12-18', '06:30', '14:30', 30, 'approved', '', 49),
  (50, 12, '2026-12-18', '16:04', '22:30', 30, 'approved', '', 50),
  (51, 2, '2026-12-19', '10:00', '18:00', 30, 'pending', '', 51),
  (52, 3, '2026-12-19', '11:04', '21:30', 30, 'pending', '', 52),
  (53, 4, '2026-12-19', '15:00', '22:00', 30, 'pending', '', 53),
  (54, 6, '2026-12-19', '11:04', '21:30', 30, 'pending', '', 54),
  (55, 8, '2026-12-19', '14:00', '22:00', 30, 'pending', '', 55),
  (56, 9, '2026-12-19', '06:34', '15:20', 30, 'pending', 'Opened early for a catering prep. Overtime week.', 56),
  (57, 10, '2026-12-19', '14:00', '22:00', 30, 'pending', '', 57),
  (58, 12, '2026-12-19', '16:04', '22:30', 30, 'pending', '', 58),
  (59, 2, '2026-12-20', '10:00', '18:00', 30, 'pending', '', 59),
  (60, 4, '2026-12-20', '15:00', '22:00', 30, 'pending', '', 60),
  (61, 5, '2026-12-20', '07:00', '15:00', 30, 'pending', '', 61),
  (62, 6, '2026-12-20', '11:16', '21:30', 30, 'pending', 'Arrived 12 minutes late. Waiting on the floor lead note.', 62),
  (63, 8, '2026-12-20', '14:00', '22:00', 30, 'pending', '', 63),
  (64, 10, '2026-12-20', '14:00', '22:00', 30, 'pending', '', 64),
  (65, 12, '2026-12-20', '16:04', '22:30', 30, 'pending', '', 65),
  (66, 5, '2026-12-21', '07:00', '15:00', 30, 'pending', '', 69),
  (67, 9, '2026-12-21', '06:34', '15:20', 30, 'pending', '', 71),
  (68, 11, '2026-12-21', '06:30', '14:30', 30, 'pending', '', 73);
select setval('timesheets_id_seq', 68);

insert into policies (id, title, category, summary, body) values
  (1, 'Employee Handbook', 'Handbook', 'How Blossom Payroll Services works day to day: hours, uniforms, guest service, and who to call.', 'Welcome to Blossom Payroll Services

This handbook is the starting point for every manager and team member. It sits alongside the policies in this hub. When a posted policy is more specific than the handbook, follow the policy.

Hours and service
The dining room opens at 7:00 a.m. and the kitchen closes at 10:00 p.m. Bar service runs from 4:00 p.m. until close. Opening leads arrive 30 minutes before the doors. Closing leads stay until the floor, line, and cash drawer are reset.

Uniforms
Front of house wears a clean black shirt, dark trousers, and closed-toe shoes. Kitchen wears the issued coat, hat, and slip-resistant shoes. Name pins are worn on every shift.

Guest recovery
If a guest is unhappy, the shift lead owns the recovery. Comp limits are posted in the office. Anything above the posted limit needs a manager.

Who to call
Schedule changes go to the assistant manager. Payroll questions go to the general manager before noon on the Monday after a pay period closes. Safety incidents are reported the same day.'),
  (2, 'Attendance and Punctuality', 'Attendance', 'Clock-in expectations, late arrivals, call-outs, and how missed shifts are recorded.', 'Show up ready to work at the posted start time. Clock in on the floor tablet no more than seven minutes before the shift.

Late arrival
A clock-in more than seven minutes after the start time is late. Three late arrivals in a rolling 30 days trigger a documented conversation with the manager. A no-call, no-show is grounds for immediate review.

Call-outs
If you cannot work a shift, call the manager on duty at least three hours before the start. Text is not a call-out unless the manager confirms it. Finding your own cover does not replace the call, but a confirmed swap is recorded as covered.

Breaks
Shifts of six hours or more include a 30-minute unpaid meal break. Shorter shifts include a 15-minute paid rest break. Breaks are taken when the floor lead releases you, not during a rush unless coverage is arranged.

Timesheets
Review your punches before the pay period closes. Tell a manager the same day if a clock-in or clock-out is wrong. Managers may adjust a punch and will leave a note explaining the change.'),
  (3, 'Paid Time Off', 'PTO', 'How PTO accrues, how to request it, and the blackout dates around holidays.', 'Full-time team members accrue paid time off starting on the 90th day of employment. Accrual is 0.0385 hours of PTO per hour worked, up to 80 hours a year. Part-time team members accrue at half that rate after one year.

Requests
Submit PTO requests at least 14 days ahead. The manager approves or declines within five days, based on coverage. A request is not approved until it appears on the schedule as time off.

Blackout dates
The week of Thanksgiving, December 23 through January 1, and Mother''s Day weekend are blackout dates. Exceptions need the general manager.

Sick time
If you are sick, call out under the attendance policy. Sick time is paid from your PTO balance when you have one. A doctor''s note is required after three consecutive missed shifts.

Unused PTO
Up to 40 unused hours carry into the next calendar year. Hours above that are paid out on the first payroll in January.'),
  (4, 'Workplace Safety', 'Safety', 'Kitchen, floor, and bar safety rules, plus what to do after an incident.', 'Every team member is responsible for a safe floor. Report a hazard before the next guest or cook walks through it.

Kitchen
Knives stay in the rack or in hand, never in a sink. Wet floors are marked before anyone walks away. Fryer oil is filtered only by a trained cook, with the basket station clear. Burns are cooled with water, not ice, and reported.

Floor and bar
Broken glass is swept, never picked up by hand. Spills are marked with a wet-floor sign immediately. Kegs are changed by someone trained on the coupler. No one climbs a shelf without a step stool.

Chemicals
Sanitizer, degreaser, and oven cleaner stay in labeled bottles. Never mix chemicals. Safety data sheets are in the office binder and in this hub.

Incidents
Any injury, no matter how small, is reported to the manager on duty before the end of the shift. Use the Incident Report form in this hub. The manager photographs the scene when it is safe to do so and files the report the same day.'),
  (5, 'Code of Conduct', 'Conduct', 'Respect, harassment, cash handling, and the standard for how the team treats guests and each other.', 'Blossom Payroll Services is a workplace where people can do careful work without being belittled, threatened, or singled out.

Respect
Speak to guests and coworkers the way you would want a new hire spoken to on their first shift. Jokes that target race, gender, religion, disability, or orientation are not welcome, including in the kitchen during service.

Harassment
Unwanted comments, touching, or messages are harassment. Tell a manager, or tell the general manager directly if the manager is involved. Reports are reviewed promptly. Retaliation against someone who reports in good faith is itself a violation.

Cash and comps
The drawer is counted at open and close by two people when staffing allows. Personal purchases are rung in before the shift or after clock-out, never during. Unauthorized comps are treated as a cash shortage.

Social media
Do not post guest information, incident details, or photos of coworkers taken at work without their consent. A public complaint about a guest is handled as a conduct issue.

Alcohol
Staff may not drink on shift, including after the last table if they are still clocked in. A team member who appears impaired is sent home and the shift is reviewed.'),
  (6, 'Payroll Schedule', 'Payroll', 'Daily and biweekly pay, approval deadlines, overtime, and when deposits land.', 'Blossom Payroll Services pays on two schedules. Most staff are paid every other Friday. Staff set to daily pay are paid the day after a closed work day.

Biweekly rhythm
A biweekly pay period is two weeks, Monday through Sunday, and closes on Sunday. Managers approve timesheets by noon on Monday. Payroll is submitted Monday afternoon. Direct deposits land on Friday.

Daily pay
Daily pay covers one work day. The day has to be closed, and that person''s timesheets from Monday through that day have to be approved, because overtime is still counted by the week. Approved daily pay is deposited the next day. Hours already paid on a daily run are left off the biweekly register.

Overtime
Hours over 40 in a single Monday-to-Sunday week are paid at 1.5 times the regular rate. Overtime is calculated by week, not by pay period or by day. A long week cannot be averaged against a short one.

Tips
Card tips are paid with the wages for that day or that biweekly period. Cash tips are declared at clock-out. Tip adjustments after payroll closes are paid on the following cycle.

Questions
If a deposit looks wrong, tell the general manager the same day for daily pay, or before Wednesday of payday week for biweekly pay. Bring the timesheet dates in question.'),
  (7, 'New Hire Onboarding Checklist', 'Onboarding', 'The first-week checklist for managers bringing a new team member onto the floor.', 'Use this checklist during a new hire''s first five shifts. The hiring manager initials each line in the personnel folder.

Before day one
Confirm the offer, start date, and uniform sizes. Add the employee to the directory with role, department, pay rate, phone, email, and hire date. Schedule a shadow shift with a trainer.

Day one
Review the handbook, attendance policy, and code of conduct. Issue the uniform and name pin. Walk the exits, extinguishers, first-aid kit, and chemical cabinet. Set up the clock-in profile and watch the first punch.

First week
Shadow at least two services in the assigned department. Complete allergen and sanitizer training for kitchen and bar hires. Introduce the new hire to the closing checklist. Confirm they can find this policy hub on their phone.

End of week one
The trainer and manager sit with the new hire for 15 minutes. Note what is solid and what needs another shadow. File this checklist with the signed handbook acknowledgment.'),
  (8, 'Incident Report Form', 'Forms', 'What to record after an injury, guest incident, or property damage, and where the report goes.', 'Complete this report the same day as the incident. The manager on duty files it with the general manager before leaving.

What happened
Date, time, and exact location. Names of the people involved, including guests if they will give a name. A plain description of what happened, in order, without guessing at fault.

Injury or damage
Body part or property affected. First aid given. Whether anyone left the premises for care. Photos taken, yes or no.

Witnesses
Names and phone numbers of anyone who saw the incident. If a guest declines to leave details, write that down.

Follow-up
Was the hazard corrected before the next shift? Who was told? Any shift coverage changed because someone went home?

Filing
Keep the completed report in the office binder and add a short note on the related timesheet if a punch or shift changed because of the incident. Do not put medical details in the schedule notes.');
select setval('policies_id_seq', 8);
