// Painted map routes. Each painting fixes the shape of an act's route: where the plinths stand and
// which painted paths join them. What waits on each plinth is still rolled per run.
// Points are in the painting's own pixels. rows[r] lists that depth's plinths left to right;
// links come from the same nearest-lane rule as the random map unless a row gives its own.

export const ROUTES = {
    1: [
        {
            id: 'nave_a',
            image: 'art/map/act1_nave_a.jpg',
            w: 2688, h: 1512,
            // A plinth's painted radius is about radius.k * (y - radius.y0): smaller toward the back.
            radius: { k: 0.17, y0: 560 },
            start: { x: 486, y: 1336 },
            rows: [
                [ { x: 1090, y: 1035 }, { x: 1170, y: 1280 } ],
                [ { x: 1380, y: 1018 }, { x: 1643, y: 1008 } ],
                [ { x: 1423, y: 903 }, { x: 1628, y: 892 }, { x: 1827, y: 880 } ],
                [ { x: 1625, y: 815 }, { x: 1792, y: 810 }, { x: 1946, y: 805 } ],
                [ { x: 1772, y: 763 }, { x: 1908, y: 763 }, { x: 2042, y: 756 } ],
                [ { x: 1875, y: 727 }, { x: 1998, y: 722 }, { x: 2115, y: 715 } ],
                [ { x: 1967, y: 698 }, { x: 2068, y: 695 }, { x: 2182, y: 690 } ],
                [ { x: 2143, y: 672 } ]
            ],
            boss: { x: 2192, y: 600 }
        }
    ]
};

export function routeFor (act, id)
{
    const list = ROUTES[act] || [];
    return list.find(r => r.id === id) || null;
}
