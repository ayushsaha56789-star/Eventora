-- Catalogue: event types, vendor (service) categories and the suggested services
-- for each event type. This is reference data, not demo data.
-- The budget percentages are SAMPLE ESTIMATES used as a starting point by the
-- budget calculator (Phase 4). They are not market prices.

CREATE TABLE event_categories (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code        VARCHAR(40)  NOT NULL,
    group_code  VARCHAR(20)  NOT NULL,
    name        VARCHAR(80)  NOT NULL,
    description VARCHAR(300),
    icon        VARCHAR(40),
    image_url   VARCHAR(300),
    trending    BOOLEAN      NOT NULL DEFAULT false,
    sort_order  INT          NOT NULL DEFAULT 0,
    active      BOOLEAN      NOT NULL DEFAULT true,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ux_event_categories_code UNIQUE (code),
    CONSTRAINT ck_event_categories_group
        CHECK (group_code IN ('PERSONAL', 'WEDDING', 'COLLEGE', 'TRADITIONAL', 'CORPORATE', 'CUSTOM'))
);

CREATE TABLE vendor_categories (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code        VARCHAR(40)  NOT NULL,
    name        VARCHAR(80)  NOT NULL,
    description VARCHAR(300),
    icon        VARCHAR(40),
    image_url   VARCHAR(300),
    sort_order  INT          NOT NULL DEFAULT 0,
    active      BOOLEAN      NOT NULL DEFAULT true,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ux_vendor_categories_code UNIQUE (code)
);

CREATE TABLE event_category_services (
    id                     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_category_id      BIGINT        NOT NULL REFERENCES event_categories (id) ON DELETE CASCADE,
    vendor_category_id     BIGINT        NOT NULL REFERENCES vendor_categories (id) ON DELETE RESTRICT,
    essential              BOOLEAN       NOT NULL DEFAULT false,
    default_budget_percent NUMERIC(5, 2) NOT NULL,
    sort_order             INT           NOT NULL DEFAULT 0,
    created_at             TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at             TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT ux_event_category_services UNIQUE (event_category_id, vendor_category_id),
    CONSTRAINT ck_event_category_services_percent
        CHECK (default_budget_percent >= 0 AND default_budget_percent <= 100)
);

CREATE INDEX ix_event_category_services_vendor_category ON event_category_services (vendor_category_id);

-- ---------------------------------------------------------------------------
-- Event categories. `icon` is a Lucide icon name; `image_url` is a local file
-- under frontend/public/images (credits in frontend/public/images/CREDITS.md).
-- ---------------------------------------------------------------------------
INSERT INTO event_categories (code, group_code, name, description, icon, image_url, trending, sort_order) VALUES
    ('birthday',           'PERSONAL',    'Birthday',           'Birthday parties for every age, from first birthdays to milestone celebrations.', 'cake',            '/images/events/birthday.webp',       true,  10),
    ('anniversary',        'PERSONAL',    'Anniversary',        'Celebrate years together with an intimate dinner or a big party.',                 'heart',           '/images/events/anniversary.webp',    false, 20),
    ('baby-shower',        'PERSONAL',    'Baby Shower',        'Godh bharai and baby shower celebrations for the parents-to-be.',                  'baby',            '/images/events/baby-shower.webp',    true,  30),
    ('naming-ceremony',    'PERSONAL',    'Naming Ceremony',    'Naamkaran and welcome ceremonies for the newest family member.',                   'flower-2',        NULL,                                 false, 40),
    ('housewarming',       'PERSONAL',    'Housewarming',       'Griha pravesh and housewarming gatherings for a new home.',                        'house',           '/images/events/housewarming.webp',   false, 50),
    ('graduation',         'PERSONAL',    'Graduation Party',   'Celebrate a graduation with family and friends.',                                  'graduation-cap',  NULL,                                 false, 60),
    ('retirement',         'PERSONAL',    'Retirement Party',   'Honour a career and the start of a new chapter.',                                  'sunset',          NULL,                                 false, 70),
    ('private-party',      'PERSONAL',    'Private Party',      'Get-togethers, kitty parties and celebrations at home or at a venue.',             'party-popper',    NULL,                                 false, 80),

    ('engagement',         'WEDDING',     'Engagement',         'Ring ceremonies and roka functions.',                                              'gem',             '/images/events/engagement.webp',     false, 110),
    ('wedding',            'WEDDING',     'Wedding',            'The wedding day: venue, food, decor, photography and more.',                       'heart-handshake', '/images/events/wedding.webp',        true,  120),
    ('reception',          'WEDDING',     'Reception',          'The post-wedding reception for family, friends and colleagues.',                   'wine',            '/images/events/reception.webp',      false, 130),
    ('haldi',              'WEDDING',     'Haldi',              'The bright and joyful haldi ceremony.',                                            'sun',             '/images/events/haldi.webp',          false, 140),
    ('mehendi',            'WEDDING',     'Mehendi',            'Mehendi functions with music, colour and henna.',                                  'hand',            '/images/events/mehendi.webp',        true,  150),
    ('sangeet',            'WEDDING',     'Sangeet',            'Music and dance nights before the wedding.',                                       'music',           '/images/events/sangeet.webp',        true,  160),
    ('bridal-shower',      'WEDDING',     'Bridal Shower',      'A celebration for the bride-to-be with close friends.',                            'flower',          NULL,                                 false, 170),
    ('pre-wedding',        'WEDDING',     'Pre-wedding Shoot',  'Photo and video shoots before the big day.',                                       'camera',          NULL,                                 false, 180),

    ('freshers',           'COLLEGE',     'Freshers Party',     'Welcome parties for new students.',                                                'users',           '/images/events/freshers.webp',       true,  210),
    ('farewell',           'COLLEGE',     'Farewell',           'Send-off parties for graduating batches.',                                         'hand-heart',      NULL,                                 false, 220),
    ('college-fest',       'COLLEGE',     'College Fest',       'Annual fests with stages, sound, food stalls and crowds.',                         'tent',            '/images/events/college-fest.webp',   false, 230),
    ('cultural-event',     'COLLEGE',     'Cultural Event',     'Dance, drama and music performances.',                                             'drama',           NULL,                                 false, 240),
    ('college-graduation', 'COLLEGE',     'Convocation',        'Convocation and graduation ceremonies.',                                           'school',          NULL,                                 false, 250),

    ('puja',               'TRADITIONAL', 'Puja',               'Home and community pujas.',                                                        'flame',           '/images/events/puja.webp',           false, 310),
    ('satyanarayan-katha', 'TRADITIONAL', 'Satyanarayan Katha', 'Satyanarayan puja and katha at home.',                                             'book-open',       NULL,                                 false, 320),
    ('navratri',           'TRADITIONAL', 'Navratri / Garba',   'Garba and dandiya nights.',                                                        'sparkles',        '/images/events/navratri.webp',       true,  330),
    ('diwali',             'TRADITIONAL', 'Diwali Celebration', 'Diwali parties and get-togethers.',                                                'lamp',            '/images/events/diwali.webp',         false, 340),
    ('rakhi',              'TRADITIONAL', 'Raksha Bandhan',     'Family gatherings for Raksha Bandhan.',                                            'gift',            NULL,                                 false, 350),
    ('karva-chauth',       'TRADITIONAL', 'Karva Chauth',       'Karva Chauth celebrations.',                                                       'moon',            NULL,                                 false, 360),
    ('regional-function',  'TRADITIONAL', 'Regional Function',  'Regional and community celebrations.',                                             'landmark',        NULL,                                 false, 370),

    ('office-party',       'CORPORATE',   'Office Party',       'Team parties and office celebrations.',                                            'building-2',      '/images/events/office-party.webp',   true,  410),
    ('product-launch',     'CORPORATE',   'Product Launch',     'Launch events for products and brands.',                                           'rocket',          '/images/events/product-launch.webp', false, 420),
    ('conference',         'CORPORATE',   'Conference',         'Conferences, seminars and summits.',                                               'presentation',    '/images/events/conference.webp',     false, 430),
    ('team-celebration',   'CORPORATE',   'Team Celebration',   'Celebrate milestones and wins with the team.',                                     'trophy',          NULL,                                 false, 440),
    ('annual-function',    'CORPORATE',   'Annual Function',    'Annual days, award nights and company functions.',                                 'award',           NULL,                                 false, 450),
    ('business-meeting',   'CORPORATE',   'Business Meeting',   'Offsites, client meetings and workshops.',                                         'briefcase',       NULL,                                 false, 460),

    ('custom',             'CUSTOM',      'Custom Event',       'Anything else: describe your own event type.',                                     'wand-sparkles',   NULL,                                 false, 900);

-- ---------------------------------------------------------------------------
-- Vendor (service) categories.
-- ---------------------------------------------------------------------------
INSERT INTO vendor_categories (code, name, description, icon, image_url, sort_order) VALUES
    ('venues',          'Venues',                  'Banquet halls, lawns, rooftops and party spaces.',     'building',         '/images/services/venues.webp',          10),
    ('caterers',        'Caterers',                'Buffets, live counters, snacks and full menus.',      'utensils-crossed', '/images/services/caterers.webp',        20),
    ('decorators',      'Decorators',              'Flowers, balloons, stage and theme decor.',           'flower-2',         '/images/services/decorators.webp',      30),
    ('photographers',   'Photographers',           'Candid, traditional and event photography.',          'camera',           '/images/services/photographers.webp',   40),
    ('videographers',   'Videographers',           'Highlight films, cinematic videos and live streams.', 'video',            '/images/services/videographers.webp',   50),
    ('dj-entertainers', 'DJs & Entertainers',      'DJs, dhol, live bands, anchors and performers.',      'music',            '/images/services/dj-entertainers.webp', 60),
    ('makeup-artists',  'Makeup Artists',          'Bridal, party and HD makeup.',                        'brush',            '/images/services/makeup-artists.webp',  70),
    ('salons',          'Salons',                  'Hair, grooming and beauty services.',                 'scissors',         NULL,                                    80),
    ('bakers',          'Bakers',                  'Custom cakes, cupcakes and dessert tables.',          'cake-slice',       '/images/services/bakers.webp',          90),
    ('event-planners',  'Event Planners',          'End-to-end planning and on-the-day coordination.',    'clipboard-list',   '/images/services/event-planners.webp',  100),
    ('invitations',     'Invitation Designers',    'Printed cards and digital invitations.',              'mail',             '/images/services/invitations.webp',     110),
    ('gifts',           'Gifts & Favours',         'Return gifts, hampers and favours.',                  'gift',             NULL,                                    120),
    ('transport',       'Transport',               'Guest transport, vintage cars and baraat vehicles.',  'car',              NULL,                                    130),
    ('sound-lighting',  'Sound & Lighting',        'PA systems, stage lighting and LED walls.',           'speaker',          '/images/services/sound-lighting.webp',  140),
    ('furniture',       'Furniture & Tent Rental', 'Chairs, tables, tents and lounge furniture.',         'armchair',         NULL,                                    150),
    ('other',           'Other Services',          'Anything else your event needs.',                     'shapes',           NULL,                                    900);

-- ---------------------------------------------------------------------------
-- Suggested services per event type. Each event type uses one template, and the
-- percentages in every template add up to 100 (checked by an integration test).
-- ---------------------------------------------------------------------------
INSERT INTO event_category_services (event_category_id, vendor_category_id, essential, default_budget_percent, sort_order)
SELECT e.id, v.id, t.essential, t.percent, t.ord
FROM (VALUES
    -- PARTY: birthdays, anniversaries, private parties, graduation and retirement parties
    ('PARTY', 'venues', true, 30, 1), ('PARTY', 'caterers', true, 30, 2), ('PARTY', 'decorators', true, 15, 3),
    ('PARTY', 'photographers', false, 10, 4), ('PARTY', 'dj-entertainers', false, 10, 5), ('PARTY', 'bakers', false, 5, 6),
    -- FAMILY: baby showers and naming ceremonies
    ('FAMILY', 'venues', true, 25, 1), ('FAMILY', 'caterers', true, 30, 2), ('FAMILY', 'decorators', true, 20, 3),
    ('FAMILY', 'photographers', false, 10, 4), ('FAMILY', 'gifts', false, 10, 5), ('FAMILY', 'bakers', false, 5, 6),
    -- HOME: housewarming
    ('HOME', 'caterers', true, 40, 1), ('HOME', 'decorators', true, 20, 2), ('HOME', 'photographers', false, 15, 3),
    ('HOME', 'gifts', false, 15, 4), ('HOME', 'sound-lighting', false, 10, 5),
    -- WEDDING: wedding day and reception
    ('WEDDING', 'venues', true, 30, 1), ('WEDDING', 'caterers', true, 25, 2), ('WEDDING', 'decorators', true, 12, 3),
    ('WEDDING', 'photographers', true, 8, 4), ('WEDDING', 'event-planners', false, 7, 5), ('WEDDING', 'videographers', false, 5, 6),
    ('WEDDING', 'makeup-artists', false, 4, 7), ('WEDDING', 'dj-entertainers', false, 4, 8), ('WEDDING', 'transport', false, 3, 9),
    ('WEDDING', 'invitations', false, 2, 10),
    -- FUNCTION: engagement, haldi, mehendi, sangeet, bridal shower
    ('FUNCTION', 'venues', true, 25, 1), ('FUNCTION', 'caterers', true, 30, 2), ('FUNCTION', 'decorators', true, 18, 3),
    ('FUNCTION', 'photographers', true, 10, 4), ('FUNCTION', 'dj-entertainers', false, 10, 5), ('FUNCTION', 'makeup-artists', false, 7, 6),
    -- SHOOT: pre-wedding shoot
    ('SHOOT', 'photographers', true, 45, 1), ('SHOOT', 'videographers', true, 30, 2), ('SHOOT', 'makeup-artists', false, 15, 3),
    ('SHOOT', 'transport', false, 10, 4),
    -- COLLEGE: freshers, farewell, fests, cultural events, convocation
    ('COLLEGE', 'venues', true, 25, 1), ('COLLEGE', 'sound-lighting', true, 20, 2), ('COLLEGE', 'dj-entertainers', true, 20, 3),
    ('COLLEGE', 'caterers', false, 20, 4), ('COLLEGE', 'decorators', false, 10, 5), ('COLLEGE', 'photographers', false, 5, 6),
    -- RITUAL: puja, katha, rakhi, karva chauth, regional functions
    ('RITUAL', 'caterers', true, 35, 1), ('RITUAL', 'decorators', true, 25, 2), ('RITUAL', 'furniture', false, 10, 3),
    ('RITUAL', 'sound-lighting', false, 10, 4), ('RITUAL', 'photographers', false, 10, 5), ('RITUAL', 'gifts', false, 10, 6),
    -- FESTIVAL: navratri and diwali
    ('FESTIVAL', 'venues', true, 25, 1), ('FESTIVAL', 'sound-lighting', true, 20, 2), ('FESTIVAL', 'decorators', true, 20, 3),
    ('FESTIVAL', 'caterers', false, 20, 4), ('FESTIVAL', 'dj-entertainers', false, 10, 5), ('FESTIVAL', 'photographers', false, 5, 6),
    -- CELEBRATION: office party, team celebration, annual function
    ('CELEBRATION', 'venues', true, 35, 1), ('CELEBRATION', 'caterers', true, 30, 2), ('CELEBRATION', 'sound-lighting', false, 10, 3),
    ('CELEBRATION', 'decorators', false, 10, 4), ('CELEBRATION', 'dj-entertainers', false, 10, 5), ('CELEBRATION', 'photographers', false, 5, 6),
    -- BUSINESS: conference, product launch, business meeting
    ('BUSINESS', 'venues', true, 40, 1), ('BUSINESS', 'caterers', true, 25, 2), ('BUSINESS', 'sound-lighting', true, 15, 3),
    ('BUSINESS', 'event-planners', false, 10, 4), ('BUSINESS', 'photographers', false, 5, 5), ('BUSINESS', 'invitations', false, 5, 6),
    -- CUSTOM: a neutral starting point
    ('CUSTOM', 'venues', true, 30, 1), ('CUSTOM', 'caterers', true, 30, 2), ('CUSTOM', 'decorators', false, 20, 3),
    ('CUSTOM', 'photographers', false, 10, 4), ('CUSTOM', 'other', false, 10, 5)
) AS t (template, vendor_code, essential, percent, ord)
JOIN (VALUES
    ('birthday', 'PARTY'), ('anniversary', 'PARTY'), ('private-party', 'PARTY'), ('graduation', 'PARTY'), ('retirement', 'PARTY'),
    ('baby-shower', 'FAMILY'), ('naming-ceremony', 'FAMILY'),
    ('housewarming', 'HOME'),
    ('wedding', 'WEDDING'), ('reception', 'WEDDING'),
    ('engagement', 'FUNCTION'), ('haldi', 'FUNCTION'), ('mehendi', 'FUNCTION'), ('sangeet', 'FUNCTION'), ('bridal-shower', 'FUNCTION'),
    ('pre-wedding', 'SHOOT'),
    ('freshers', 'COLLEGE'), ('farewell', 'COLLEGE'), ('college-fest', 'COLLEGE'), ('cultural-event', 'COLLEGE'), ('college-graduation', 'COLLEGE'),
    ('puja', 'RITUAL'), ('satyanarayan-katha', 'RITUAL'), ('rakhi', 'RITUAL'), ('karva-chauth', 'RITUAL'), ('regional-function', 'RITUAL'),
    ('navratri', 'FESTIVAL'), ('diwali', 'FESTIVAL'),
    ('office-party', 'CELEBRATION'), ('team-celebration', 'CELEBRATION'), ('annual-function', 'CELEBRATION'),
    ('conference', 'BUSINESS'), ('product-launch', 'BUSINESS'), ('business-meeting', 'BUSINESS'),
    ('custom', 'CUSTOM')
) AS m (event_code, template) ON m.template = t.template
JOIN event_categories e ON e.code = m.event_code
JOIN vendor_categories v ON v.code = t.vendor_code;
