/* course.js: the whole course map in one place.
 *
 * RULES is the axiom system. Every rule has a kind:
 *   word    : an undefined word or a definition ("what a word means")
 *   axiom   : a starting rule we agree on without proof
 *   theorem : a rule we PROVE, using only rules that came before it (`uses`)
 * The Rulebook page draws the family tree from `uses`, so every theorem can be
 * traced back to axioms.
 * Students never see the word "axiom": axiom cards are shown as "basic rules",
 * presented as facts students can check by dragging and measuring.
 */
(function () {
  const UNITS = [
    { id: 'u0', n: 0, title: 'Welcome to Geometry Land', emoji: '🗺️', color: 'teal', blurb: 'Shapes all around us, why we check instead of just looking, and your first proof.' },
    { id: 'u1', n: 1, title: 'Rulers & Protractors', emoji: '📏', color: 'blue', blurb: 'Our first rules: measuring lengths and angles, and the X rule.' },
    { id: 'u2', n: 2, title: 'Copycat Triangles', emoji: '🔺', color: 'red', blurb: 'When are two triangles exact copies? SAS, ASA, SSS and the isosceles triangle.' },
    { id: 'u3', n: 3, title: 'Parallel Worlds', emoji: '🛤️', color: 'green', blurb: 'Mystery numbers, parallel lines, the 180° triangle rule, polygons, and triangle inequalities.' },
    { id: 'u4', n: 4, title: 'Four-Sided Families', emoji: '🔷', color: 'purple', blurb: 'Parallelograms, rectangles, rhombuses, squares, kites, and a surprising midpoint trick.' },
    { id: 'u5', n: 5, title: 'How Much Space?', emoji: '🟩', color: 'orange', blurb: 'Measuring area with squares, all the way to the Pythagorean theorem.' },
    { id: 'u6', n: 6, title: 'Same Shape, Different Size', emoji: '🔍', color: 'pink', blurb: 'A ratio toolkit, scaling, similar triangles, and measuring a tree with its shadow.' },
    { id: 'u7', n: 7, title: 'Going in Circles', emoji: '⭕', color: 'gold', blurb: 'Chords, inscribed angles, tangents, and the centers of a triangle.' },
    { id: 'u8', n: 8, title: 'Grand Challenges', emoji: '🏆', color: 'ink', blurb: 'Strategies for finding proofs, boss-level problems, and final review labs.' },
  ];

  // id: "unit-lesson". slug is the file name in lessons/.
  const LESSONS = [
    { id: '0-1', unit: 'u0', min: 50, slug: '0-1-what-is-a-proof', title: 'Shapes All Around Us', emoji: '🏡', blurb: 'Spot and build triangles, squares and circles, learn why we check instead of just looking, and meet your first proof.', cards: [] },
    { id: '0-2', unit: 'u0', min: 45, slug: '0-2-points-lines-and-words', title: 'Points, Lines & Words', emoji: '✏️', blurb: 'Dots, lines and corners, and our very first rule card.', cards: ['word-point-line', 'word-segment-ray', 'word-angle', 'ax-line', 'thm-lines-meet-once'] },

    { id: '1-1', unit: 'u1', min: 45, slug: '1-1-the-ruler-axiom', title: 'The Ruler Rule', emoji: '📏', blurb: 'Distances, adding segments, and the one-and-only midpoint.', cards: ['ax-ruler', 'word-midpoint', 'word-congruent-segments', 'thm-midpoint'] },
    { id: '1-2', unit: 'u1', min: 40, slug: '1-2-the-protractor-axiom', title: 'The Protractor Rule', emoji: '📐', blurb: 'Measuring angles, adding angles, and splitting an angle in half.', cards: ['ax-protractor', 'word-angle-types', 'word-angle-bisector', 'thm-angle-bisector-exists'] },
    { id: '1-3', unit: 'u1', min: 35, slug: '1-3-straight-lines-and-the-x-rule', title: 'Straight Lines & the X Rule', emoji: '❌', blurb: 'Angles on a straight line, vertical angles, and right angles.', cards: ['word-linear-pair', 'ax-linear-pair', 'word-vertical-angles', 'thm-vertical-angles', 'thm-around-a-point', 'word-perpendicular', 'thm-perpendicular'] },
    { id: '1-4', unit: 'u1', min: 40, slug: '1-4-mix-up-rulers-and-angles', title: 'Mix-Up: Rulers & Angles', emoji: '🧩', blurb: 'Puzzles that mix points, lines, rulers, protractors and the X rule.', cards: [] },

    { id: '2-1', unit: 'u2', min: 60, slug: '2-1-copycat-shapes', title: 'Copycat Shapes', emoji: '👯', blurb: 'What “congruent” means, and why the order of letters matters.', cards: ['word-triangle', 'word-congruent'] },
    { id: '2-2', unit: 'u2', min: 45, slug: '2-2-the-sas-axiom', title: 'The SAS Rule', emoji: '🔒', blurb: 'Two sides and the angle between them lock a triangle. SSA does not!', cards: ['ax-sas'] },
    { id: '2-3', unit: 'u2', min: 55, slug: '2-3-isosceles-triangles', title: 'Isosceles Triangles', emoji: '🏔️', blurb: 'Equal sides give equal angles: our first big proof.', cards: ['word-isosceles', 'thm-isosceles', 'thm-equilateral'] },
    { id: '2-4', unit: 'u2', min: 60, slug: '2-4-the-asa-theorem', title: 'The ASA Theorem', emoji: '🪁', blurb: 'Prove ASA from SAS, then flip the isosceles theorem around.', cards: ['thm-asa', 'thm-isosceles-converse'] },
    { id: '2-5', unit: 'u2', min: 40, slug: '2-5-the-sss-theorem', title: 'The SSS Theorem', emoji: '🌉', blurb: 'Three sides are enough, which is why bridges are full of triangles.', cards: ['thm-sss'] },
    { id: '2-6', unit: 'u2', min: 50, slug: '2-6-the-perpendicular-bisector', title: 'The Fair-Share Line', emoji: '⚖️', blurb: 'Every point on the perpendicular bisector is equally far from both ends.', cards: ['word-perp-bisector', 'thm-perp-bisector', 'thm-perp-bisector-converse'] },
    { id: '2-7', unit: 'u2', min: 40, slug: '2-7-mix-up-copycat-triangles', title: 'Mix-Up: Copycat Triangles', emoji: '🧩', blurb: 'Spot the right copycat test, and bring back rulers, angles and the X rule.', cards: [] },

    { id: '3-0', unit: 'u3', min: 40, slug: '3-0-mystery-numbers', title: 'Mystery Numbers', emoji: '🎁', blurb: 'Find the number hiding in the box: balance pictures, guess-check-improve, and letters that stand for numbers.', cards: [] },
    { id: '3-1', unit: 'u3', min: 40, slug: '3-1-the-parallel-axiom', title: 'The Parallel Rule', emoji: '🛤️', blurb: 'Train tracks, F-angles, Z-angles and C-angles.', cards: ['word-parallel', 'word-transversal', 'ax-parallel', 'thm-alternate-angles', 'thm-co-interior', 'thm-one-parallel', 'thm-parallel-same'] },
    { id: '3-2', unit: 'u3', min: 45, slug: '3-2-the-180-rule', title: 'The 180° Triangle Rule', emoji: '🍕', blurb: 'Every triangle’s angles add to 180°. Prove it, then use it.', cards: ['thm-triangle-sum', 'thm-exterior-angle'] },
    { id: '3-3', unit: 'u3', min: 40, slug: '3-3-polygon-angles', title: 'Polygon Angles', emoji: '⬡', blurb: 'Pentagons, hexagons, and a turtle that always turns 360°.', cards: ['word-polygon', 'thm-polygon-sum', 'thm-exterior-sum'] },
    { id: '3-4', unit: 'u3', min: 40, slug: '3-4-aas-and-hl', title: 'AAS, HL & Angle Bisectors', emoji: '🧭', blurb: 'Two more copycat tests, and the point that is equally far from two walls.', cards: ['word-distance-line', 'thm-aas', 'thm-hl', 'thm-angle-bisector'] },
    { id: '3-5', unit: 'u3', min: 35, slug: '3-5-triangle-inequalities', title: 'Can These Sticks Make a Triangle?', emoji: '🥢', blurb: 'The biggest side faces the biggest angle, and the triangle inequality.', cards: ['thm-bigger-side', 'thm-triangle-inequality'] },
    { id: '3-6', unit: 'u3', min: 40, slug: '3-6-mix-up-parallel-worlds', title: 'Mix-Up: Parallel Worlds', emoji: '🧩', blurb: 'Angle chases that mix parallel lines, triangle sums and copycat triangles.', cards: [] },

    { id: '4-1', unit: 'u4', min: 40, slug: '4-1-parallelograms', title: 'Parallelograms', emoji: '▱', blurb: 'Opposite sides equal, opposite angles equal, diagonals cut in half.', cards: ['word-parallelogram', 'thm-parallelogram'] },
    { id: '4-2', unit: 'u4', min: 40, slug: '4-2-parallelogram-detectives', title: 'Parallelogram Detectives', emoji: '🕵️', blurb: 'Three clues that prove a shape must be a parallelogram.', cards: ['thm-parallelogram-tests'] },
    { id: '4-3', unit: 'u4', min: 45, slug: '4-3-the-quadrilateral-family', title: 'The Quadrilateral Family Tree', emoji: '🌳', blurb: 'Rectangles, rhombuses, squares, kites and trapezoids, and their diagonals.', cards: ['word-quadrilaterals', 'thm-rectangle-diagonals', 'thm-rhombus-diagonals', 'thm-kite'] },
    { id: '4-4', unit: 'u4', min: 40, slug: '4-4-the-midpoint-theorem', title: 'The Midsegment Theorem', emoji: '✨', blurb: 'Join two midpoints and magic happens, even in a wobbly four-sided shape.', cards: ['thm-midsegment', 'thm-varignon'] },
    { id: '4-5', unit: 'u4', min: 40, slug: '4-5-mix-up-four-sided-shapes', title: 'Mix-Up: Four-Sided Shapes', emoji: '🧩', blurb: 'Quadrilateral puzzles that call on parallels, triangles and copycat tests.', cards: [] },

    { id: '5-1', unit: 'u5', min: 45, slug: '5-1-area-axioms', title: 'The Area Rules', emoji: '🟩', blurb: 'What area is, and the rules for measuring it.', cards: ['ax-area'] },
    { id: '5-2', unit: 'u5', min: 45, slug: '5-2-parallelograms-and-triangles', title: 'Slide, Cut & Halve', emoji: '✂️', blurb: 'Area of parallelograms and triangles, and the shape that keeps its area while you push it.', cards: ['thm-parallelogram-area', 'thm-triangle-area', 'thm-same-height'] },
    { id: '5-3', unit: 'u5', min: 35, slug: '5-3-trapezoids-and-more', title: 'Trapezoids & Tricky Shapes', emoji: '🧩', blurb: 'Trapezoids, kites, and shapes built from pieces.', cards: ['thm-trapezoid-area', 'thm-diagonal-area'] },
    { id: '5-4', unit: 'u5', min: 45, slug: '5-4-the-pythagorean-theorem', title: 'The Pythagorean Theorem', emoji: '📐', blurb: 'a² + b² = c², proved by moving four triangles around.', cards: ['thm-pythagoras', 'thm-pythagoras-converse'] },
    { id: '5-5', unit: 'u5', min: 35, slug: '5-5-mix-up-area-and-pythagoras', title: 'Mix-Up: Area & Pythagoras', emoji: '🧩', blurb: 'Area and Pythagoras puzzles that bring back shapes, angles and triangles.', cards: [] },

    { id: '6-0', unit: 'u6', min: 45, slug: '6-0-ratio-toolkit', title: 'Ratio Toolkit', emoji: '🧰', blurb: 'Equal fractions with pictures, cross products, sharing in a ratio, and “how many times bigger?”.', cards: ['word-ratio'] },
    { id: '6-1', unit: 'u6', min: 45, slug: '6-1-scaling', title: 'Zoom In, Zoom Out', emoji: '🔍', blurb: 'Ratios, scale drawings, maps, and stretching shapes from a point.', cards: ['word-similar'] },
    { id: '6-2', unit: 'u6', min: 40, slug: '6-2-the-side-splitter', title: 'The Side-Splitter Theorem', emoji: '🪚', blurb: 'A line parallel to one side cuts the other two in the same ratio.', cards: ['thm-height-ratio', 'thm-side-splitter', 'thm-side-splitter-converse'] },
    { id: '6-3', unit: 'u6', min: 40, slug: '6-3-similar-triangles', title: 'Similar Triangles', emoji: '🌲', blurb: 'Two matching angles are enough. Measure a tree with its shadow!', cards: ['thm-aa', 'thm-sas-similarity'] },
    { id: '6-4', unit: 'u6', min: 45, slug: '6-4-similarity-in-action', title: 'Similarity in Action', emoji: '🪞', blurb: 'Areas grow by k², and a second proof of Pythagoras.', cards: ['thm-area-scale', 'thm-right-triangle-altitude'] },
    { id: '6-5', unit: 'u6', min: 45, slug: '6-5-mix-up-scaling-and-similarity', title: 'Mix-Up: Scaling & Similarity', emoji: '🧩', blurb: 'Similar-triangle puzzles that mix in parallels, area and Pythagoras.', cards: [] },

    { id: '7-1', unit: 'u7', min: 40, slug: '7-1-circle-basics', title: 'Circle Basics', emoji: '⭕', blurb: 'Radius, chord, arc, and finding the center of a broken plate.', cards: ['word-circle', 'thm-chord'] },
    { id: '7-2', unit: 'u7', min: 60, slug: '7-2-inscribed-angles', title: 'Angles in Circles', emoji: '🎯', blurb: 'The inscribed angle theorem and the semicircle surprise.', cards: ['word-inscribed-angle', 'thm-inscribed-angle', 'thm-thales', 'thm-same-arc'] },
    { id: '7-3', unit: 'u7', min: 60, slug: '7-3-cyclic-and-tangent', title: 'Cyclic Shapes & Tangents', emoji: '🛞', blurb: 'Four points on a circle, and lines that just touch it.', cards: ['thm-cyclic-quad', 'word-tangent', 'thm-tangent', 'thm-tangent-lengths'] },
    { id: '7-4', unit: 'u7', min: 50, slug: '7-4-triangle-centers', title: 'The Centers of a Triangle', emoji: '🎪', blurb: 'Three lines that always meet at one point. Three times!', cards: ['thm-circumcenter', 'thm-incenter', 'thm-centroid'] },
    { id: '7-5', unit: 'u7', min: 40, slug: '7-5-mix-up-circles-and-centers', title: 'Mix-Up: Circles & Centers', emoji: '🧩', blurb: 'Circle puzzles that mix in triangles, similarity and the Pythagorean theorem.', cards: [] },

    { id: '8-1', unit: 'u8', min: 60, slug: '8-1-how-to-find-a-proof', title: 'How to Find a Proof', emoji: '🔦', blurb: 'Work backwards, draw a helper line, hunt for copycat triangles.', cards: [] },
    { id: '8-2', unit: 'u8', min: 60, slug: '8-2-boss-levels', title: 'Boss Levels', emoji: '👑', blurb: 'Mixed challenges that use everything you have collected.', cards: [] },
    { id: '8-3', unit: 'u8', min: 45, slug: '8-3-review-lab-shapes-and-area', title: 'Review Lab: Shapes & Area', emoji: '🔬', blurb: 'Four-sided shapes, area and Pythagoras, practiced again with older rules mixed in.', cards: [] },
    { id: '8-4', unit: 'u8', min: 45, slug: '8-4-review-lab-similarity', title: 'Review Lab: Scaling & Similarity', emoji: '🔬', blurb: 'Ratios, the side-splitter, similar triangles and area scaling, practiced again.', cards: [] },
    { id: '8-5', unit: 'u8', min: 45, slug: '8-5-review-lab-circles-and-centers', title: 'Review Lab: Circles & Centers', emoji: '🔬', blurb: 'Chords, inscribed angles, tangents and triangle centers, practiced again.', cards: [] },
    { id: '8-6', unit: 'u8', min: 45, slug: '8-6-final-review-everything', title: 'Final Review: Everything', emoji: '🏁', blurb: 'The whole course in one mixed-up challenge, with the newest topics practiced most.', cards: [] },
  ];

  // kind: word | axiom | theorem.   `uses`: rules this one depends on.
  const R = [
    // ---- Unit 0
    ['word-point-line', 'word', 'Point, line, plane', 'The tiniest pieces', 'A <b>point</b> is an exact spot with no size at all. A <b>line</b> is perfectly straight, has no thickness, and goes on forever both ways. The <b>plane</b> is the flat page everything lives on, going on forever too.', []],
    ['word-segment-ray', 'word', 'Segment & ray', 'Pieces of lines', 'Segment <b>AB</b> is the part of a line from A to B (both ends included). Ray <b>AB</b> starts at A and goes forever through B.', ['word-point-line']],
    ['word-angle', 'word', 'Angle', 'Two rays, one corner', 'An <b>angle</b> is two rays that start at the same point, called the <b>vertex</b>. ∠ABC has its vertex at B (the middle letter).', ['word-segment-ray']],
    ['ax-line', 'axiom', 'Line Rule', 'Two dots, one line', 'Through any two different points there is <b>exactly one</b> line.', ['word-point-line']],
    ['thm-lines-meet-once', 'theorem', 'Lines Meet Once', 'No double crossings', 'Two different lines cross at <b>at most one</b> point.', ['ax-line']],
    // ---- Unit 1
    ['ax-ruler', 'axiom', 'Ruler Rule', 'Every gap has a length', 'Any two points have a distance, a positive number. Points on a line can be numbered like a ruler, so the distance is the difference of their numbers. So if B is between A and C, then <b>AB + BC = AC</b> (segment addition).', ['word-segment-ray']],
    ['word-midpoint', 'word', 'Midpoint', 'Exactly halfway', 'M is the <b>midpoint</b> of AB if M is on segment AB and AM = MB.', ['ax-ruler']],
    ['word-congruent-segments', 'word', 'Congruent segments', 'Same length, exact copies', 'Segments are <b>congruent</b> (≅) when they have the same length: each is an exact copy of the other. We draw matching tick marks on them.', ['ax-ruler']],
    ['thm-midpoint', 'theorem', 'Midpoint Theorem', 'One and only one middle', 'Every segment has <b>exactly one</b> midpoint.', ['ax-ruler', 'word-midpoint']],
    ['ax-protractor', 'axiom', 'Protractor Rule', 'Every angle has a size', 'Every angle has a measure between 0° and 180°. On one side of a ray, there is exactly one ray for each measure. And if ray BD is inside ∠ABC, then <b>∠ABD + ∠DBC = ∠ABC</b> (angle addition).', ['word-angle']],
    ['word-angle-types', 'word', 'Kinds of angles', 'Acute, right, obtuse', '<b>Acute</b>: less than 90°. <b>Right</b>: exactly 90°. <b>Obtuse</b>: between 90° and 180°. A <b>straight angle</b> is a straight line: 180°.', ['ax-protractor']],
    ['word-angle-bisector', 'word', 'Angle bisector', 'Splits an angle in half', 'A ray that splits an angle into two equal angles.', ['ax-protractor']],
    ['thm-angle-bisector-exists', 'theorem', 'Bisector Exists', 'Every angle can be halved', 'Every angle has <b>exactly one</b> bisector.', ['ax-protractor', 'word-angle-bisector']],
    ['word-linear-pair', 'word', 'Linear pair', 'Neighbours on a line', 'Two angles form a <b>linear pair</b> if they share a side and their other sides make a straight line.', ['word-angle']],
    ['ax-linear-pair', 'axiom', 'Straight Line Rule', 'A straight line is 180°', 'The two angles of a linear pair add up to <b>180°</b>.', ['word-linear-pair', 'ax-protractor']],
    ['word-vertical-angles', 'word', 'Vertical angles', 'Opposite corners of an X', 'When two lines cross, the angles opposite each other are <b>vertical angles</b>.', ['word-angle']],
    ['thm-vertical-angles', 'theorem', 'The X Rule', 'Vertical angles are equal', 'When two lines cross, <b>opposite angles are equal</b>.', ['ax-linear-pair', 'word-vertical-angles']],
    ['thm-around-a-point', 'theorem', 'Full Turn', 'All the way round is 360°', 'Angles all the way around a point add up to <b>360°</b>.', ['ax-linear-pair', 'ax-protractor']],
    ['word-perpendicular', 'word', 'Perpendicular', 'Meeting at a right angle', 'Two lines are <b>perpendicular</b> (⊥) if they meet at a right angle.', ['word-angle-types']],
    ['thm-perpendicular', 'theorem', 'Four Right Angles', 'One right angle makes four', 'If two lines cross and one angle is 90°, then <b>all four</b> angles are 90°.', ['ax-linear-pair', 'thm-vertical-angles', 'word-perpendicular']],
    // ---- Unit 2
    ['word-triangle', 'word', 'Triangle', 'Three corners, three sides', 'Three points not on one line, joined by three segments. △ABC has vertices A, B, C.', ['word-segment-ray', 'word-angle']],
    ['word-congruent', 'word', 'Congruent triangles', 'Exact copies', '△ABC ≅ △DEF means you can match A→D, B→E, C→F so that <b>all three sides and all three angles</b> match. The order of the letters tells you which parts match.', ['word-triangle']],
    ['ax-sas', 'axiom', 'SAS Rule', 'Side–Angle–Side locks a triangle', 'If two sides and the angle <b>between them</b> match two sides and the angle between them in another triangle, the triangles are congruent.', ['word-congruent', 'ax-ruler', 'ax-protractor']],
    ['word-isosceles', 'word', 'Isosceles & equilateral', 'Two or three equal sides', 'An <b>isosceles</b> triangle has two equal sides (the <b>legs</b>); the angles at the ends of the third side are its <b>base angles</b>. An <b>equilateral</b> triangle has all three sides equal.', ['word-triangle']],
    ['thm-isosceles', 'theorem', 'Isosceles Theorem', 'Equal sides → equal angles', 'In an isosceles triangle, the <b>base angles are equal</b>.', ['ax-sas', 'word-isosceles']],
    ['thm-equilateral', 'theorem', 'Equilateral Angles', 'All sides equal → all angles equal', 'In an equilateral triangle, <b>all three angles are equal</b>.', ['thm-isosceles']],
    ['thm-asa', 'theorem', 'ASA Theorem', 'Angle–Side–Angle', 'If two angles and the side <b>between them</b> match, the triangles are congruent.', ['ax-sas', 'ax-ruler', 'ax-protractor', 'thm-lines-meet-once']],
    ['thm-isosceles-converse', 'theorem', 'Isosceles Converse', 'Equal angles → equal sides', 'If two angles of a triangle are equal, the sides <b>opposite</b> them are equal.', ['thm-asa', 'word-isosceles']],
    ['thm-sss', 'theorem', 'SSS Theorem', 'Side–Side–Side', 'If all three sides match, the triangles are congruent.', ['ax-sas', 'thm-isosceles', 'ax-protractor']],
    ['word-perp-bisector', 'word', 'Perpendicular bisector', 'The fair-share line', 'The line through the midpoint of a segment, perpendicular to it.', ['word-midpoint', 'word-perpendicular']],
    ['thm-perp-bisector', 'theorem', 'Fair-Share Theorem', 'On the line → equally far', 'Every point on the perpendicular bisector of AB is <b>the same distance</b> from A and from B.', ['ax-sas', 'word-perp-bisector']],
    ['thm-perp-bisector-converse', 'theorem', 'Fair-Share Converse', 'Equally far → on the line', 'Any point the same distance from A and B lies <b>on</b> the perpendicular bisector of AB.', ['thm-sss', 'ax-linear-pair', 'word-perp-bisector']],
    // ---- Unit 3
    ['word-parallel', 'word', 'Parallel lines', 'Never meeting', 'Two lines in the plane are <b>parallel</b> (∥) if they never meet.', ['word-point-line']],
    ['word-transversal', 'word', 'Transversal angles', 'F, Z and C shapes', 'A <b>transversal</b> crosses two lines. <b>Corresponding</b> angles make an F shape, <b>alternate</b> angles make a Z, and <b>co-interior</b> angles make a C.', ['word-angle']],
    ['ax-parallel', 'axiom', 'Parallel Rule', 'F-angles and parallel lines', 'Two lines cut by a transversal are parallel <b>exactly when</b> their corresponding (F) angles are equal.', ['word-parallel', 'word-transversal']],
    ['thm-alternate-angles', 'theorem', 'Z-Angle Theorem', 'Alternate angles', 'Two lines cut by a transversal are parallel exactly when their <b>alternate (Z) angles are equal</b>.', ['ax-parallel', 'thm-vertical-angles']],
    ['thm-co-interior', 'theorem', 'C-Angle Theorem', 'Co-interior angles', 'Two lines cut by a transversal are parallel exactly when their <b>co-interior (C) angles add to 180°</b>.', ['ax-parallel', 'ax-linear-pair']],
    ['thm-one-parallel', 'theorem', 'One Parallel', 'Exactly one parallel', 'Through a point not on a line there is <b>exactly one</b> parallel line.', ['ax-parallel', 'ax-protractor']],
    ['thm-parallel-same', 'theorem', 'Parallel Partners', 'Friends of the same line', 'If two different lines are both parallel to a third line, they are <b>parallel to each other</b>.', ['thm-one-parallel', 'word-parallel']],
    ['thm-triangle-sum', 'theorem', '180° Rule', 'Triangle angle sum', 'The three angles of every triangle add up to <b>180°</b>.', ['thm-one-parallel', 'thm-alternate-angles', 'ax-protractor', 'ax-linear-pair']],
    ['thm-exterior-angle', 'theorem', 'Outside Angle Theorem', 'Exterior angle', 'An exterior angle of a triangle equals the <b>sum of the two far-away inside angles</b>.', ['thm-triangle-sum', 'ax-linear-pair']],
    ['word-polygon', 'word', 'Polygon', 'Many corners', 'A closed shape made of segments. A <b>regular</b> polygon has all sides equal and all angles equal.', ['word-segment-ray']],
    ['thm-polygon-sum', 'theorem', 'Polygon Angle Sum', '(n − 2) × 180°', 'The inside angles of a polygon with n sides add to <b>(n − 2) × 180°</b>.', ['thm-triangle-sum', 'ax-protractor', 'word-polygon']],
    ['thm-exterior-sum', 'theorem', 'Turtle Theorem', 'Outside angles add to 360°', 'Walk around any convex polygon: the turns (exterior angles) add up to <b>360°</b>.', ['thm-polygon-sum', 'ax-linear-pair']],
    ['thm-aas', 'theorem', 'AAS Theorem', 'Angle–Angle–Side', 'If two angles and a side <b>not between them</b> match, the triangles are congruent.', ['thm-asa', 'thm-triangle-sum']],
    ['thm-hl', 'theorem', 'HL Theorem', 'Hypotenuse–Leg', 'If two <b>right</b> triangles have equal hypotenuses and one pair of equal legs, they are congruent.', ['thm-isosceles', 'thm-aas', 'ax-linear-pair', 'ax-sas', 'ax-ruler']],
    ['word-distance-line', 'word', 'Distance to a line', 'The shortest way to a line', 'The <b>distance</b> from a point to a line is the length of the <b>perpendicular</b> path from the point to the line: the path that meets the line at 90°.', ['word-perpendicular', 'ax-ruler']],
    ['thm-angle-bisector', 'theorem', 'Angle Bisector Theorem', 'Equally far from both walls', 'A point on an angle’s bisector is <b>equally far</b> from both sides of the angle, and a point inside the angle that is equally far from both sides is on the bisector.', ['thm-aas', 'thm-hl', 'word-angle-bisector', 'word-distance-line']],
    ['thm-bigger-side', 'theorem', 'Big Side, Big Angle', 'Biggest side faces biggest angle', 'In a triangle, the <b>longer side is opposite the bigger angle</b>, and the bigger angle is opposite the longer side.', ['thm-isosceles', 'thm-exterior-angle']],
    ['thm-triangle-inequality', 'theorem', 'Triangle Inequality', 'The shortcut is shortest', 'Any two sides of a triangle add up to <b>more than</b> the third side.', ['thm-bigger-side', 'thm-isosceles', 'ax-protractor']],
    // ---- Unit 4
    ['word-parallelogram', 'word', 'Parallelogram', 'Two pairs of parallel sides', 'A <b>quadrilateral</b> is a polygon with four sides. A <b>parallelogram</b> is a quadrilateral whose <b>both pairs of opposite sides are parallel</b>.', ['word-polygon', 'word-parallel']],
    ['word-quadrilaterals', 'word', 'Quadrilateral family', 'Four-sided shapes', '<b>Parallelogram</b>: both pairs of opposite sides parallel. <b>Rectangle</b>: four right angles. <b>Rhombus</b>: four equal sides. <b>Square</b>: both. <b>Trapezoid</b>: at least one pair of parallel sides. <b>Kite</b>: two pairs of equal neighbouring sides.', ['word-polygon', 'word-parallel', 'word-parallelogram']],
    ['thm-parallelogram', 'theorem', 'Parallelogram Theorem', 'What every parallelogram has', 'In a parallelogram, <b>opposite sides are equal</b>, <b>opposite angles are equal</b>, and the <b>diagonals cut each other in half</b>.', ['thm-alternate-angles', 'thm-asa', 'word-parallelogram']],
    ['thm-parallelogram-tests', 'theorem', 'Parallelogram Tests', 'Clues that prove it', 'A quadrilateral is a parallelogram if (1) both pairs of opposite sides are equal, or (2) one pair of sides is equal <b>and</b> parallel, or (3) its diagonals cut each other in half.', ['thm-sss', 'ax-sas', 'thm-alternate-angles', 'thm-vertical-angles']],
    ['thm-rectangle-diagonals', 'theorem', 'Rectangle Diagonals', 'Equal diagonals', 'A rectangle is a parallelogram, and its <b>diagonals are equal</b>.', ['thm-co-interior', 'thm-parallelogram', 'ax-sas', 'word-quadrilaterals']],
    ['thm-rhombus-diagonals', 'theorem', 'Rhombus Diagonals', 'Perpendicular diagonals', 'A rhombus is a parallelogram, and its <b>diagonals are perpendicular</b> and bisect its angles.', ['thm-parallelogram-tests', 'thm-parallelogram', 'thm-sss', 'ax-linear-pair']],
    ['thm-kite', 'theorem', 'Kite Theorem', 'A kite’s line of symmetry', 'In a kite, the diagonal between the two “tip” corners is the <b>perpendicular bisector</b> of the other diagonal.', ['thm-perp-bisector-converse']],
    ['thm-midsegment', 'theorem', 'Midsegment Theorem', 'Half and parallel', 'The segment joining the midpoints of two sides of a triangle is <b>parallel to the third side</b> and <b>half as long</b>.', ['ax-sas', 'thm-parallelogram-tests', 'thm-parallelogram', 'word-midpoint']],
    ['thm-varignon', 'theorem', 'Varignon’s Theorem', 'Midpoints make a parallelogram', 'Join the midpoints of the sides of <b>any</b> quadrilateral: you always get a parallelogram.', ['thm-midsegment', 'thm-parallel-same', 'thm-parallelogram-tests']],
    // ---- Unit 5
    ['ax-area', 'axiom', 'Area Rules', 'The rules of area', 'Every shape has an area (a positive number). <b>Congruent</b> shapes have equal areas. If a shape is cut into pieces, the <b>pieces’ areas add up</b> to the whole. A rectangle’s area is <b>length × width</b>.', ['word-congruent', 'word-quadrilaterals']],
    ['thm-parallelogram-area', 'theorem', 'Parallelogram Area', 'Base × height', 'Area of a parallelogram = <b>base × height</b>.', ['ax-area', 'thm-aas', 'thm-parallelogram']],
    ['thm-triangle-area', 'theorem', 'Triangle Area', 'Half of base × height', 'Area of a triangle = <b>½ × base × height</b>.', ['thm-parallelogram-area', 'thm-sss', 'ax-area']],
    ['thm-same-height', 'theorem', 'Same Base, Same Height', 'Push the top, keep the area', 'Triangles with the same base and the same height have the <b>same area</b>, however slanted they are.', ['thm-triangle-area', 'thm-co-interior', 'thm-parallelogram']],
    ['thm-trapezoid-area', 'theorem', 'Trapezoid Area', 'Half of (bottom + top) × height', 'Area of a trapezoid = <b>½ × (bottom + top) × height</b>, where the bottom and the top are its two parallel sides.', ['thm-triangle-area', 'ax-area']],
    ['thm-diagonal-area', 'theorem', 'Diagonal Area', 'Kites and rhombuses', 'If a quadrilateral’s diagonals are perpendicular, its area is <b>½ × one diagonal × the other diagonal</b>.', ['thm-triangle-area', 'ax-area']],
    ['thm-pythagoras', 'theorem', 'Pythagorean Theorem', 'a² + b² = c²', 'In a right triangle with legs a and b and hypotenuse c: <b>a² + b² = c²</b>.', ['ax-area', 'thm-triangle-area', 'thm-triangle-sum', 'ax-sas']],
    ['thm-pythagoras-converse', 'theorem', 'Pythagorean Converse', 'Testing for a right angle', 'If a triangle’s sides satisfy <b>a² + b² = c²</b>, the angle opposite c is a right angle.', ['thm-pythagoras', 'thm-sss']],
    // ---- Unit 6
    ['word-ratio', 'word', 'Ratio & scale factor', 'How many times bigger', 'A <b>ratio</b> compares two amounts by dividing. “2 to 3”, written <b>2 : 3</b>, is the fraction 2/3. A <b>scale factor</b> says how many times bigger: scale factor 2 doubles every length, ½ halves it.', ['ax-ruler']],
    ['word-similar', 'word', 'Similar shapes', 'Same shape, any size', 'Two shapes are <b>similar</b> (∼) if matching angles are equal and all matching sides are in the same ratio.', ['word-ratio', 'word-congruent']],
    ['thm-height-ratio', 'theorem', 'Height Ratio', 'Same height: areas follow the bases', 'Two triangles with the <b>same height</b> have areas in the same ratio as their <b>bases</b>: if one base is 3 times the other, so is the area.', ['thm-triangle-area']],
    ['thm-side-splitter', 'theorem', 'Side-Splitter Theorem', 'Parallel cuts in proportion', 'A line parallel to one side of a triangle cuts the other two sides <b>in the same ratio</b>.', ['thm-height-ratio', 'thm-same-height', 'ax-parallel', 'thm-parallelogram', 'ax-area']],
    ['thm-side-splitter-converse', 'theorem', 'Side-Splitter Converse', 'Proportional cuts are parallel', 'If a line cuts two sides of a triangle in the same ratio, it is <b>parallel</b> to the third side.', ['thm-side-splitter', 'thm-one-parallel']],
    ['thm-aa', 'theorem', 'AA Similarity', 'Two angles are enough', 'If two angles of one triangle equal two angles of another, the triangles are <b>similar</b>.', ['thm-side-splitter', 'thm-triangle-sum', 'ax-sas', 'ax-parallel', 'ax-ruler', 'thm-one-parallel', 'thm-parallelogram']],
    ['thm-sas-similarity', 'theorem', 'SAS Similarity', 'Ratio–Angle–Ratio', 'If two sides are in the same ratio and the angles between them are equal, the triangles are <b>similar</b>.', ['thm-side-splitter-converse', 'ax-sas', 'thm-aa']],
    ['thm-area-scale', 'theorem', 'Area Scale', 'Scale k → area k²', 'If similar shapes have scale factor k, their areas are in ratio <b>k²</b>.', ['thm-aa', 'thm-triangle-area']],
    ['thm-right-triangle-altitude', 'theorem', 'Altitude Theorem', 'Three similar right triangles', 'The altitude to the hypotenuse splits a right triangle into <b>two triangles similar to it</b> (and to each other).', ['thm-aa', 'thm-triangle-sum']],
    // ---- Unit 7
    ['word-circle', 'word', 'Circle words', 'Radius, chord, diameter, arc', 'A <b>circle</b> is all points at one distance (the <b>radius</b>) from a center. A <b>chord</b> joins two points on it; a <b>diameter</b> is a chord through the center; an <b>arc</b> is a piece of the circle.', ['ax-ruler']],
    ['thm-chord', 'theorem', 'Chord Theorem', 'Centers lie on fair-share lines', 'The perpendicular bisector of any chord passes through the <b>center</b>.', ['thm-perp-bisector-converse', 'word-circle']],
    ['word-inscribed-angle', 'word', 'Central & inscribed angles', 'Angles in a circle', 'A <b>central angle</b> has its vertex at the center. An <b>inscribed angle</b> has its vertex on the circle. Both “stand on” an arc.', ['word-circle', 'word-angle']],
    ['thm-inscribed-angle', 'theorem', 'Inscribed Angle Theorem', 'Half the central angle', 'An inscribed angle is <b>half</b> the central angle standing on the same arc.', ['thm-isosceles', 'thm-exterior-angle', 'word-inscribed-angle']],
    ['thm-thales', 'theorem', 'Thales’ Theorem', 'Semicircles make right angles', 'An angle inscribed in a semicircle is a <b>right angle</b>.', ['thm-inscribed-angle']],
    ['thm-same-arc', 'theorem', 'Same Arc Theorem', 'Angles on the same arc', 'Inscribed angles standing on the same arc are <b>equal</b>.', ['thm-inscribed-angle']],
    ['thm-cyclic-quad', 'theorem', 'Cyclic Quadrilateral', 'Opposite angles add to 180°', 'If all four corners of a quadrilateral are on a circle, its <b>opposite angles add to 180°</b>.', ['thm-same-arc', 'thm-triangle-sum', 'ax-protractor']],
    ['word-tangent', 'word', 'Tangent', 'Just touching', 'A <b>tangent</b> line touches a circle at exactly one point.', ['word-circle']],
    ['thm-tangent', 'theorem', 'Tangent Theorem', 'Tangent ⊥ radius', 'A tangent is <b>perpendicular</b> to the radius at the touching point.', ['thm-bigger-side', 'thm-triangle-sum', 'ax-sas', 'word-tangent']],
    ['thm-tangent-lengths', 'theorem', 'Two Tangents', 'Equal tangent lengths', 'The two tangent segments from an outside point to a circle are <b>equal</b>.', ['thm-tangent', 'thm-hl']],
    ['thm-circumcenter', 'theorem', 'Circumcenter', 'Fair-share lines meet', 'The three perpendicular bisectors of a triangle <b>meet at one point</b>, the center of the circle through all three corners.', ['thm-perp-bisector', 'thm-perp-bisector-converse', 'ax-parallel']],
    ['thm-incenter', 'theorem', 'Incenter', 'Angle bisectors meet', 'The three angle bisectors of a triangle <b>meet at one point</b>, the center of the circle that touches all three sides.', ['thm-angle-bisector', 'thm-bigger-side']],
    ['thm-centroid', 'theorem', 'Centroid', 'Balancing point', 'The three medians of a triangle <b>meet at one point</b>, two-thirds of the way along each median. A cardboard triangle balances there.', ['thm-midsegment', 'thm-parallelogram', 'thm-parallelogram-tests', 'thm-one-parallel', 'ax-ruler']],
  ];
  const RULES = {};
  R.forEach(([id, kind, name, nick, statement, uses], i) => { RULES[id] = { id, kind, name, nick, statement, uses, order: i }; });
  for (const L of LESSONS) for (const c of L.cards) if (RULES[c]) RULES[c].lesson = L.id;

  // Special reasons used in proofs that are not rule cards. `desc` is the one-line, kid-friendly
  // explanation shown when a student taps the reason in a proof puzzle. Keep the ids: lessons cite them.
  const REASONS = {
    given: { name: 'Given', nick: 'We were told this', kind: 'given', desc: 'The puzzle told us this at the start, so we can use it.' },
    construction: { name: 'We drew it', nick: 'Construction', kind: 'given', desc: 'We drew this extra point or line ourselves, using a rule that says we are allowed to.' },
    algebra: { name: 'Working it out', nick: 'Number facts and simple steps', kind: 'logic', desc: 'Number facts and simple steps: add, take away, multiply, halve, or do the same thing to both sides.' },
    same: { name: 'Same thing', nick: 'It is shared', kind: 'logic', desc: 'Both shapes share this side or angle, and anything equals itself.' },
    sameas: { name: 'Equal to the same thing', nick: 'Both equal a third thing', kind: 'logic', desc: 'If two things are both equal to the same third thing, they are equal to each other.' },
    cpct: { name: 'Matching parts', nick: 'Parts of congruent triangles match', kind: 'logic', desc: 'The two triangles are exact copies, so their matching sides and angles are equal.' },
    above: { name: 'Shown above', nick: 'From an earlier step', kind: 'logic', desc: 'We already showed this in an earlier step of this proof.' },
    definition: { name: 'Definition', nick: 'What the word means', kind: 'logic', desc: 'This is just what the word means.' },
    pretend: { name: 'Let’s pretend', nick: 'Suppose and see', kind: 'logic', desc: 'We suppose something is true, just to see what would happen. If that leads to something impossible, it can’t be true.' },
    bigger: { name: 'Bigger than bigger', nick: 'Chain of bigger', kind: 'logic', desc: 'If a is bigger than b, and b is bigger than c, then a is bigger than c. It still works when one link in the chain is “equal” instead of “bigger”.' },
    counting: { name: 'Counting', nick: 'Count them up', kind: 'logic', desc: 'We count the things carefully, one by one (or count how they grow in a pattern).' },
  };

  // Translations (js/i18n/<lang>.js, loaded before this file) replace the words, never the structure.
  const T = window.GEO_I18N;
  if (T) {
    const over = (obj, tr) => { if (tr) for (const k of Object.keys(tr)) if (typeof tr[k] === 'string' && k in obj) obj[k] = tr[k]; };
    UNITS.forEach((u) => over(u, T.units && T.units[u.id]));
    LESSONS.forEach((l) => over(l, T.lessons && T.lessons[l.id]));
    Object.values(RULES).forEach((r) => over(r, T.rules && T.rules[r.id]));
    Object.keys(REASONS).forEach((k) => over(REASONS[k], T.reasons && T.reasons[k]));
  }

  window.Course = { UNITS, LESSONS, RULES, REASONS,
    lesson: (id) => LESSONS.find((l) => l.id === id),
    unit: (id) => UNITS.find((u) => u.id === id),
    lessonIndex: (id) => LESSONS.findIndex((l) => l.id === id),
  };
})();
