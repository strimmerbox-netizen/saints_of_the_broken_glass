// Painted map routes. Each painting fixes the shape of an act's route: where the plinths stand and
// which painted paths join them. What waits on each plinth is still rolled per run.
// Points are in the painting's own pixels. rows[r] lists that depth's plinths left to right;
// links come from the same nearest-lane rule as the random map unless a row gives its own.

export const ROUTES = {
    1: [
        {
            id: 'nave_a',
            image: 'art/map/act1_nave_a.jpg',
            w: 1344, h: 756,
            start: { x: 243, y: 668 },
            rows: [
                [ { x: 545, y: 515 }, { x: 585, y: 640 } ],
                [ { x: 690, y: 510 }, { x: 822, y: 504 } ],
                [ { x: 712, y: 451 }, { x: 813, y: 447 }, { x: 913, y: 441 } ],
                [ { x: 812, y: 408 }, { x: 895, y: 406 }, { x: 974, y: 403 } ],
                [ { x: 887, y: 382 }, { x: 953, y: 380 }, { x: 1021, y: 378 } ],
                [ { x: 935, y: 364 }, { x: 998, y: 362 }, { x: 1057, y: 357 } ],
                [ { x: 983, y: 349 }, { x: 1034, y: 347 }, { x: 1090, y: 345 } ],
                [ { x: 1070, y: 333 } ]
            ],
            boss: { x: 1105, y: 278 }
        }
    ]
};

export function routeFor (act, id)
{
    const list = ROUTES[act] || [];
    return list.find(r => r.id === id) || null;
}
