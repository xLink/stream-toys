<?php

use App\Models\User;
use App\Models\Tetris\Room;
use App\Models\Tetris\RoomPlayer;
use App\Models\Tetris\RoomPiece;
use Illuminate\Support\Str;
use Illuminate\Support\Facades\Event;

beforeEach(function () {
    Event::fake();
});

function makeMPUser(array $attributes = []): User
{
    $user = new User();
    $user->id = $attributes['id'] ?? Str::uuid();
    $user->auth_id = $attributes['auth_id'] ?? (string) rand(100000000, 999999999);
    $user->username = $attributes['username'] ?? 'player' . rand(1000, 9999);
    $user->email = $attributes['email'] ?? 'player' . rand(1000, 9999) . '@example.com';
    $user->save();

    return $user;
}

function makeMPRoom(User $owner, array $overrides = []): Room
{
    return Room::create(array_merge([
        'id' => Str::uuid(),
        'name' => 'Test Room',
        'user_id' => $owner->id,
        'mode' => 'coop',
        'seed' => 12345,
        'dexes' => ['kanto'],
        'selection_type' => 'tetris',
        'extraOptions' => [
            'tetriminosToGenerate' => 3,
            'perRow' => 10,
        ],
    ], $overrides));
}

// --- Index ---

test('tetris-mp index page loads', function () {
    $response = $this->get('/tetris-mp');

    $response->assertStatus(200);
    $response->assertInertia(fn ($page) => $page
        ->component('Pages/TetrisMP', false)
        ->has('optionsObjects')
    );
});

// --- Room creation ---

test('authenticated user can create a room', function () {
    $user = makeMPUser();

    $response = $this->actingAs($user)->post('/tetris-mp', [
        'name' => 'My Room',
        'seed' => 42,
        'mode' => 'coop',
        'username' => $user->username,
        'color' => '#ff0000',
        'pokedex' => ['kanto'],
        'tetriminosToGenerate' => 3,
        'perRow' => 10,
    ]);

    $response->assertStatus(200);
    $response->assertJsonStructure(['room-uuid']);

    $this->assertDatabaseHas('tetris_room', [
        'name' => 'My Room',
        'mode' => 'coop',
        'seed' => 42,
    ]);
});

test('room creation validates required fields', function () {
    $user = makeMPUser();

    $response = $this->actingAs($user)->postJson('/tetris-mp', []);

    $response->assertStatus(422);
    $response->assertJsonValidationErrors(['name', 'mode', 'username', 'color', 'pokedex', 'tetriminosToGenerate', 'perRow']);
});

test('room creation rejects invalid mode', function () {
    $user = makeMPUser();

    $response = $this->actingAs($user)->postJson('/tetris-mp', [
        'name' => 'Bad Mode Room',
        'seed' => 1,
        'mode' => 'invalid',
        'username' => $user->username,
        'color' => '#ff0000',
        'pokedex' => ['kanto'],
        'tetriminosToGenerate' => 3,
        'perRow' => 10,
    ]);

    $response->assertStatus(422);
    $response->assertJsonValidationErrors(['mode']);
});

test('room creation rejects invalid pokedex', function () {
    $user = makeMPUser();

    $response = $this->actingAs($user)->postJson('/tetris-mp', [
        'name' => 'Bad Dex Room',
        'seed' => 1,
        'mode' => 'coop',
        'username' => $user->username,
        'color' => '#ff0000',
        'pokedex' => ['fakegen'],
        'tetriminosToGenerate' => 3,
        'perRow' => 10,
    ]);

    $response->assertStatus(422);
    $response->assertJsonValidationErrors(['pokedex.0']);
});

// --- Room loading ---

test('room page loads for existing room', function () {
    $user = makeMPUser();
    $room = makeMPRoom($user);

    $response = $this->actingAs($user)->get('/tetris-mp/' . $room->id);

    $response->assertStatus(200);
    $response->assertInertia(fn ($page) => $page
        ->component('Pages/TetrisMP/MPIndex', false)
        ->has('pokedexData')
        ->where('uuid', (string) $room->id)
        ->has('state')
        ->has('players')
    );
});

test('room page 404s for non-existent uuid', function () {
    $response = $this->get('/tetris-mp/' . Str::uuid());

    $response->assertStatus(404);
});

// --- Join room ---

test('authenticated user can join a room', function () {
    $owner = makeMPUser(['username' => 'owner']);
    $room = makeMPRoom($owner);
    $joiner = makeMPUser(['username' => 'joiner']);

    $response = $this->actingAs($joiner)->postJson('/tetris-mp/' . $room->id . '/join', [
        'color' => '#00ff00',
    ]);

    $response->assertStatus(200);
    $response->assertJsonStructure(['message', 'players']);

    $this->assertDatabaseHas('tetris_room_players', [
        'room_id' => $room->id,
        'user_id' => $joiner->id,
        'color' => '#00ff00',
    ]);
});

test('unauthenticated user cannot join a room', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);

    $response = $this->postJson('/tetris-mp/' . $room->id . '/join', [
        'color' => '#00ff00',
    ]);

    $response->assertStatus(401);
});

test('player cannot join same room twice', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);
    $player = makeMPUser(['username' => 'duper']);

    $room->players()->create([
        'user_id' => $player->id,
        'color' => '#ff0000',
    ]);

    $response = $this->actingAs($player)->postJson('/tetris-mp/' . $room->id . '/join', [
        'color' => '#00ff00',
    ]);

    $response->assertStatus(401);
    $response->assertJson(['message' => 'Player already in room']);
});

// --- Add new cell ---

test('player can add a cell to the board', function () {
    $owner = makeMPUser(['username' => 'cellowner']);
    $room = makeMPRoom($owner);

    $room->players()->create([
        'user_id' => $owner->id,
        'color' => '#ff0000',
    ]);

    $response = $this->actingAs($owner)->postJson('/tetris-mp/' . $room->id . '/add-new-cell', [
        'type' => 'i',
        'x' => 0,
        'y' => 0,
        'rotation' => 0,
        'username' => 'cellowner',
    ]);

    $response->assertStatus(200);

    $this->assertDatabaseHas('tetris_room_pieces', [
        'room_id' => $room->id,
        'type' => 'i',
        'x' => 0,
        'y' => 0,
        'section' => 'history',
    ]);
});

test('add cell rejects invalid piece type', function () {
    $owner = makeMPUser(['username' => 'badtype']);
    $room = makeMPRoom($owner);

    $room->players()->create([
        'user_id' => $owner->id,
        'color' => '#ff0000',
    ]);

    $response = $this->actingAs($owner)->postJson('/tetris-mp/' . $room->id . '/add-new-cell', [
        'type' => 'x',
        'x' => 0,
        'y' => 0,
        'rotation' => 0,
        'username' => 'badtype',
    ]);

    $response->assertStatus(422);
    $response->assertJsonValidationErrors(['type']);
});

test('add cell rejects username not in room', function () {
    $owner = makeMPUser(['username' => 'roomhost']);
    $room = makeMPRoom($owner);

    $room->players()->create([
        'user_id' => $owner->id,
        'color' => '#ff0000',
    ]);

    $response = $this->actingAs($owner)->postJson('/tetris-mp/' . $room->id . '/add-new-cell', [
        'type' => 'i',
        'x' => 0,
        'y' => 0,
        'rotation' => 0,
        'username' => 'notinroom',
    ]);

    $response->assertStatus(422);
    $response->assertJsonValidationErrors(['username']);
});

// --- Remove last cell ---

test('remove last cell works', function () {
    $owner = makeMPUser(['username' => 'remover']);
    $room = makeMPRoom($owner);

    RoomPiece::create([
        'id' => Str::uuid(),
        'room_id' => $room->id,
        'user_id' => $owner->id,
        'type' => 't',
        'rotation' => 0,
        'x' => 1,
        'y' => 1,
        'section' => 'history',
    ]);

    $response = $this->actingAs($owner)->postJson('/tetris-mp/' . $room->id . '/remove-last-cell');

    $response->assertStatus(200);

    $this->assertDatabaseMissing('tetris_room_pieces', [
        'room_id' => $room->id,
        'section' => 'history',
    ]);
});

// --- Regenerate board ---

test('regenerate board returns success', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);

    $response = $this->actingAs($owner)->get('/tetris-mp/' . $room->id . '/regenerate-board');

    $response->assertStatus(200);
    $response->assertJson(['message' => 'Board regenerated successfully']);
});

// --- Update player ---

test('player can update their color', function () {
    $owner = makeMPUser(['username' => 'colorchanger']);
    $room = makeMPRoom($owner);

    $room->players()->create([
        'user_id' => $owner->id,
        'color' => '#ff0000',
    ]);

    $response = $this->actingAs($owner)->postJson('/tetris-mp/' . $room->id . '/update-player', [
        'username' => 'colorchanger',
        'color' => '#0000ff',
    ]);

    $response->assertStatus(200);

    $this->assertDatabaseHas('tetris_room_players', [
        'room_id' => $room->id,
        'user_id' => $owner->id,
        'color' => '#0000ff',
    ]);
});

// --- Room state ---

test('room state includes history and tracked cells', function () {
    $owner = makeMPUser(['username' => 'statecheck']);
    $room = makeMPRoom($owner);

    $room->players()->create([
        'user_id' => $owner->id,
        'color' => '#ff0000',
    ]);

    RoomPiece::create([
        'id' => Str::uuid(),
        'room_id' => $room->id,
        'user_id' => $owner->id,
        'type' => 'o',
        'rotation' => 0,
        'x' => 2,
        'y' => 3,
        'section' => 'history',
    ]);

    RoomPiece::create([
        'id' => Str::uuid(),
        'room_id' => $room->id,
        'user_id' => $owner->id,
        'type' => '.',
        'rotation' => 0,
        'x' => 5,
        'y' => 5,
        'section' => 'tracked',
    ]);

    $state = $room->toStateArray($owner->id);

    expect($state['history'])->toHaveCount(1);
    expect($state['history'][0])->toMatchArray([
        'type' => 'o',
        'x' => 2,
        'y' => 3,
        'username' => 'statecheck',
    ]);
    expect($state['trackedCells'])->toHaveCount(1);
    expect($state['trackedCells'][0])->toMatchArray(['x' => 5, 'y' => 5]);
});

test('room players array lists all players', function () {
    $owner = makeMPUser(['username' => 'theowner']);
    $other = makeMPUser(['username' => 'theother']);
    $room = makeMPRoom($owner);

    $room->players()->create(['user_id' => $owner->id, 'color' => '#ff0000']);
    $room->players()->create(['user_id' => $other->id, 'color' => '#00ff00']);

    $players = $room->toPlayersArray();

    expect($players)->toHaveCount(2);

    $usernames = collect($players)->pluck('username')->sort()->values()->toArray();
    expect($usernames)->toBe(['theother', 'theowner']);

    $ownerEntry = collect($players)->firstWhere('username', 'theowner');
    expect($ownerEntry['color'])->toBe('#ff0000');
    expect($ownerEntry)->toHaveKey('owner');
});

// --- Spectator ---

test('spectator page loads without auth', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);

    $response = $this->get('/tetris-mp/' . $room->id . '/spectate');

    $response->assertStatus(200);
    $response->assertInertia(fn ($page) => $page
        ->component('Pages/TetrisMP/Spectate', false)
        ->has('pokedexData')
        ->where('uuid', (string) $room->id)
        ->has('state')
        ->has('players')
    );
});

test('spectator page 404s for non-existent room', function () {
    $response = $this->get('/tetris-mp/' . \Illuminate\Support\Str::uuid() . '/spectate');

    $response->assertStatus(404);
});

// --- Game modes ---

test('all three game modes are accepted', function () {
    $user = makeMPUser();

    foreach (['coop', 'blackout', 'vs'] as $mode) {
        $response = $this->actingAs($user)->postJson('/tetris-mp', [
            'name' => "Room $mode",
            'seed' => 1,
            'mode' => $mode,
            'username' => $user->username,
            'color' => '#ff0000',
            'pokedex' => ['kanto'],
            'tetriminosToGenerate' => 3,
            'perRow' => 10,
        ]);

        $response->assertStatus(200);
    }
});

test('all valid piece types are accepted', function () {
    $owner = makeMPUser(['username' => 'piecetester']);
    $room = makeMPRoom($owner);

    $room->players()->create([
        'user_id' => $owner->id,
        'color' => '#ff0000',
    ]);

    foreach (['i', 'j', 'l', 'o', 's', 'z', 't', '.'] as $type) {
        $response = $this->actingAs($owner)->postJson('/tetris-mp/' . $room->id . '/add-new-cell', [
            'type' => $type,
            'x' => 0,
            'y' => 0,
            'rotation' => 0,
            'username' => 'piecetester',
        ]);

        $response->assertStatus(200);
    }
});

// --- Ghost pieces ---

test('player can save ghost pieces', function () {
    $owner = makeMPUser(['username' => 'ghostsaver']);
    $room = makeMPRoom($owner);

    $response = $this->actingAs($owner)->postJson('/tetris-mp/' . $room->id . '/save-ghosts', [
        'ghostPieces' => json_encode([
            ['type' => 't', 'rotation' => 1, 'x' => 3, 'y' => 4],
            ['type' => '.', 'rotation' => 0, 'x' => 7, 'y' => 2],
        ]),
    ]);

    $response->assertStatus(200);

    $this->assertDatabaseHas('tetris_room_pieces', [
        'room_id' => $room->id,
        'user_id' => $owner->id,
        'type' => 't',
        'rotation' => 1,
        'x' => 3,
        'y' => 4,
        'section' => 'ghost',
    ]);
    expect($room->pieces()->where('section', 'ghost')->count())->toBe(2);
});

test('saving ghost pieces replaces only the current user\'s ghosts', function () {
    $owner = makeMPUser(['username' => 'ghostowner']);
    $other = makeMPUser(['username' => 'ghostother']);
    $room = makeMPRoom($owner);

    $this->actingAs($other)->postJson('/tetris-mp/' . $room->id . '/save-ghosts', [
        'ghostPieces' => json_encode([['type' => 'o', 'rotation' => 0, 'x' => 1, 'y' => 1]]),
    ])->assertStatus(200);

    $this->actingAs($owner)->postJson('/tetris-mp/' . $room->id . '/save-ghosts', [
        'ghostPieces' => json_encode([['type' => 'i', 'rotation' => 0, 'x' => 5, 'y' => 5]]),
    ])->assertStatus(200);

    // owner clears their ghosts
    $this->actingAs($owner)->postJson('/tetris-mp/' . $room->id . '/save-ghosts', [
        'ghostPieces' => json_encode([]),
    ])->assertStatus(200);

    expect($room->pieces()->where('section', 'ghost')->where('user_id', $owner->id)->count())->toBe(0);
    expect($room->pieces()->where('section', 'ghost')->where('user_id', $other->id)->count())->toBe(1);
});

test('saving ghost pieces requires auth', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);

    $response = $this->postJson('/tetris-mp/' . $room->id . '/save-ghosts', [
        'ghostPieces' => json_encode([['type' => 'o', 'rotation' => 0, 'x' => 1, 'y' => 1]]),
    ]);

    $response->assertStatus(401);
    expect($room->pieces()->where('section', 'ghost')->count())->toBe(0);
});

test('saving ghost pieces rejects invalid pieces', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);

    $response = $this->actingAs($owner)->postJson('/tetris-mp/' . $room->id . '/save-ghosts', [
        'ghostPieces' => json_encode([['type' => 'q', 'rotation' => 0, 'x' => 1, 'y' => 1]]),
    ]);
    $response->assertStatus(422);

    $response = $this->actingAs($owner)->postJson('/tetris-mp/' . $room->id . '/save-ghosts', [
        'ghostPieces' => json_encode([['type' => 'o', 'rotation' => 7, 'x' => -1, 'y' => 1]]),
    ]);
    $response->assertStatus(422);
});

test('room state includes only the requesting user\'s ghost pieces', function () {
    $owner = makeMPUser(['username' => 'ghoststate']);
    $other = makeMPUser(['username' => 'ghoststate2']);
    $room = makeMPRoom($owner);

    foreach ([[$owner, 'l', 2, 3], [$other, 'z', 6, 6]] as [$user, $type, $x, $y]) {
        RoomPiece::create([
            'id' => Str::uuid(),
            'room_id' => $room->id,
            'user_id' => $user->id,
            'type' => $type,
            'rotation' => 2,
            'x' => $x,
            'y' => $y,
            'section' => 'ghost',
        ]);
    }

    $state = $room->toStateArray($owner->id);
    expect($state['ghostPieces'])->toHaveCount(1);
    expect($state['ghostPieces'][0])->toMatchArray(['type' => 'l', 'rotation' => 2, 'x' => 2, 'y' => 3]);

    // ghost pieces are never part of the public (spectator/broadcast) state
    expect($room->toStateArray())->not->toHaveKey('ghostPieces');

    // and they don't leak into history
    expect($state['history'])->toHaveCount(0);
});

test('clearing the board removes all ghost pieces', function () {
    $owner = makeMPUser(['username' => 'ghostclear']);
    $other = makeMPUser(['username' => 'ghostclear2']);
    $room = makeMPRoom($owner);

    foreach ([$owner, $other] as $user) {
        RoomPiece::create([
            'id' => Str::uuid(),
            'room_id' => $room->id,
            'user_id' => $user->id,
            'type' => 'o',
            'rotation' => 0,
            'x' => 1,
            'y' => 1,
            'section' => 'ghost',
        ]);
    }

    $response = $this->actingAs($owner)->post('/tetris-mp/' . $room->id . '/save', [
        'name' => 'Test Room',
        'seed' => '12345',
        'mode' => 'coop',
        'pokedex' => json_encode(['kanto']),
        'perRow' => '10',
        'tetriminosToGenerate' => 3,
        'sort' => 'random',
        'selectionType' => 'tetris',
        'perPlayer' => 'false',
        'trackedCells' => json_encode([]),
        'history' => json_encode([]),
        'clearAll' => 'true',
    ]);

    $response->assertStatus(200);
    expect($room->pieces()->where('section', 'ghost')->count())->toBe(0);
});

test('changing the seed, pokedex or selection type removes all ghost pieces', function () {
    $owner = makeMPUser(['username' => 'ghostseed']);
    $room = makeMPRoom($owner);

    $makeGhost = fn () => RoomPiece::create([
        'id' => Str::uuid(),
        'room_id' => $room->id,
        'user_id' => $owner->id,
        'type' => 'o',
        'rotation' => 0,
        'x' => 1,
        'y' => 1,
        'section' => 'ghost',
    ]);

    $save = fn (array $overrides) => $this->actingAs($owner)->post('/tetris-mp/' . $room->id . '/save', array_merge([
        'name' => 'Test Room',
        'seed' => '12345',
        'mode' => 'coop',
        'pokedex' => json_encode(['kanto']),
        'perRow' => '10',
        'tetriminosToGenerate' => 3,
        'sort' => 'random',
        'selectionType' => 'tetris',
        'perPlayer' => 'false',
        'trackedCells' => json_encode([]),
        'history' => json_encode([]),
        'clearAll' => 'false',
    ], $overrides))->assertStatus(200);

    // unrelated save keeps ghosts
    $makeGhost();
    $save(['cellSize' => '80']);
    expect($room->pieces()->where('section', 'ghost')->count())->toBe(1);

    // seed change clears them
    $save(['seed' => '54321']);
    expect($room->pieces()->where('section', 'ghost')->count())->toBe(0);

    // pokedex change clears them
    $makeGhost();
    $save(['seed' => '54321', 'pokedex' => json_encode(['kanto', 'johto'])]);
    expect($room->pieces()->where('section', 'ghost')->count())->toBe(0);

    // selection type change clears them
    $makeGhost();
    $save(['seed' => '54321', 'pokedex' => json_encode(['kanto', 'johto']), 'selectionType' => 'single']);
    expect($room->pieces()->where('section', 'ghost')->count())->toBe(0);
});

// --- Save room ---

function mpSavePayload(array $overrides = []): array
{
    return array_merge([
        'name' => 'Test Room',
        'seed' => '12345',
        'mode' => 'coop',
        'pokedex' => json_encode(['kanto']),
        'perRow' => '10',
        'tetriminosToGenerate' => 3,
        'sort' => 'random',
        'selectionType' => 'tetris',
        'perPlayer' => 'false',
        'trackedCells' => json_encode([]),
        'history' => json_encode([]),
        'clearAll' => 'false',
    ], $overrides);
}

function makeMPPiece(Room $room, User $user, string $section, array $overrides = []): RoomPiece
{
    return RoomPiece::create(array_merge([
        'id' => Str::uuid(),
        'room_id' => $room->id,
        'user_id' => $user->id,
        'type' => 'o',
        'rotation' => 0,
        'x' => 1,
        'y' => 1,
        'section' => $section,
    ], $overrides));
}

test('save room rejects missing and invalid fields', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);

    $this->actingAs($owner)
        ->postJson('/tetris-mp/' . $room->id . '/save', [])
        ->assertStatus(422)
        ->assertJsonStructure(['errors' => ['name', 'seed', 'mode', 'pokedex', 'history']]);

    $this->actingAs($owner)
        ->postJson('/tetris-mp/' . $room->id . '/save', mpSavePayload(['mode' => 'nope', 'perPlayer' => 'maybe']))
        ->assertStatus(422)
        ->assertJsonValidationErrors(['mode', 'perPlayer'], 'errors');
});

test('save room persists settings and extra options', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);

    $this->actingAs($owner)->post('/tetris-mp/' . $room->id . '/save', mpSavePayload([
        'name' => 'Renamed',
        'mode' => 'vs',
        'perRow' => '12',
        'perPlayer' => 'true',
        'cellSize' => '80',
        'shuffleBlanks' => 'true',
        'uniquePieces' => 'true',
    ]))->assertStatus(200);

    $room->refresh();
    expect($room->name)->toBe('Renamed');
    expect($room->mode)->toBe('vs');
    expect($room->extraOptions)->toMatchArray([
        'perRow' => '12',
        'perPlayer' => true,
        'cellSize' => 80,
        'cellSpacing' => 1,
        'boardStatsPosition' => 'top',
        'shuffleBlanks' => true,
        'blankRows' => false,
        'uniquePieces' => true,
    ]);
});

test('save room replaces history and maps usernames to players', function () {
    $owner = makeMPUser(['username' => 'histowner']);
    $player = makeMPUser(['username' => 'HistPlayer']);
    $room = makeMPRoom($owner);
    $room->players()->create(['user_id' => $player->id, 'color' => '#00ff00']);

    makeMPPiece($room, $owner, 'history', ['x' => 9, 'y' => 9]);

    $this->actingAs($owner)->post('/tetris-mp/' . $room->id . '/save', mpSavePayload([
        'history' => json_encode([
            ['type' => 'i', 'rotation' => 1, 'x' => 0, 'y' => 0, 'username' => 'histplayer'],
            ['type' => 't', 'rotation' => 2, 'x' => 4, 'y' => 2, 'username' => 'someone-else'],
        ]),
    ]))->assertStatus(200);

    $history = $room->pieces()->where('section', 'history')->oldest()->get();
    expect($history)->toHaveCount(2);
    expect($history[0]->only(['type', 'x', 'y', 'user_id']))->toBe(['type' => 'i', 'x' => 0, 'y' => 0, 'user_id' => (string) $player->id]);
    // unknown usernames fall back to the room owner
    expect($history[1]->user_id)->toBe((string) $owner->id);
});

test('save room in coop replaces shared tracked cells under the owner', function () {
    $owner = makeMPUser();
    $player = makeMPUser();
    $room = makeMPRoom($owner);
    $room->players()->create(['user_id' => $player->id, 'color' => '#00ff00']);
    makeMPPiece($room, $player, 'tracked', ['type' => '.']);

    $this->actingAs($player)->post('/tetris-mp/' . $room->id . '/save', mpSavePayload([
        'trackedCells' => json_encode([['x' => 3, 'y' => 4]]),
    ]))->assertStatus(200);

    $tracked = $room->pieces()->where('section', 'tracked')->get();
    expect($tracked)->toHaveCount(1);
    expect($tracked[0]->only(['x', 'y', 'user_id']))->toBe(['x' => 3, 'y' => 4, 'user_id' => (string) $owner->id]);
});

test('save room in vs only replaces the requesting player\'s tracked cells', function () {
    $owner = makeMPUser();
    $player = makeMPUser();
    $room = makeMPRoom($owner, ['mode' => 'vs']);
    $room->players()->create(['user_id' => $player->id, 'color' => '#00ff00']);
    makeMPPiece($room, $owner, 'tracked', ['type' => '.', 'x' => 7]);
    makeMPPiece($room, $player, 'tracked', ['type' => '.', 'x' => 8]);

    $this->actingAs($player)->post('/tetris-mp/' . $room->id . '/save', mpSavePayload([
        'mode' => 'vs',
        'trackedCells' => json_encode([['x' => 2, 'y' => 2]]),
    ]))->assertStatus(200);

    expect($room->pieces()->where('section', 'tracked')->where('user_id', $owner->id)->pluck('x')->all())->toBe([7]);
    expect($room->pieces()->where('section', 'tracked')->where('user_id', $player->id)->pluck('x')->all())->toBe([2]);
});

test('save room with clearAll wipes every player\'s tracked cells', function () {
    $owner = makeMPUser();
    $player = makeMPUser();
    $room = makeMPRoom($owner, ['mode' => 'vs']);
    makeMPPiece($room, $player, 'tracked', ['type' => '.']);

    $this->actingAs($owner)->post('/tetris-mp/' . $room->id . '/save', mpSavePayload([
        'mode' => 'vs',
        'clearAll' => 'true',
    ]))->assertStatus(200);

    expect($room->pieces()->where('section', 'tracked')->count())->toBe(0);
});

test('save room broadcasts UpdateBoard with the ghost clear flag only when the board changed', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);

    $this->actingAs($owner)->post('/tetris-mp/' . $room->id . '/save', mpSavePayload())->assertStatus(200);
    Event::assertDispatched(\App\Events\Tetris\UpdateBoard::class, fn ($e) => $e->room === (string) $room->id && !$e->clearAll && !$e->clearGhosts);

    $this->actingAs($owner)->post('/tetris-mp/' . $room->id . '/save', mpSavePayload(['seed' => '999']))->assertStatus(200);
    Event::assertDispatched(\App\Events\Tetris\UpdateBoard::class, fn ($e) => !$e->clearAll && $e->clearGhosts);
});

// --- UpdateBoard payload ---

test('UpdateBoard payload never carries ghost pieces unless clearing them', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);
    makeMPPiece($room, $owner, 'ghost');
    makeMPPiece($room, $owner, 'tracked', ['type' => '.']);
    makeMPPiece($room, $owner, 'history');

    $plain = (new \App\Events\Tetris\UpdateBoard($room->id, $room))->broadcastWith()['objRoom']['state'];
    expect($plain)->not->toHaveKey('ghostPieces');
    expect($plain['trackedCells'])->toHaveCount(1);

    $ghosts = (new \App\Events\Tetris\UpdateBoard($room->id, $room, false, true))->broadcastWith()['objRoom']['state'];
    expect($ghosts['ghostPieces'])->toBe([]);
    expect($ghosts['trackedCells'])->toHaveCount(1);

    $all = (new \App\Events\Tetris\UpdateBoard($room->id, $room, true))->broadcastWith()['objRoom']['state'];
    expect($all['ghostPieces'])->toBe([]);
    expect($all['trackedCells'])->toBe([]);
});

// --- Save auth ---

test('save room and save tracked require a logged in user', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner, ['name' => 'Original']);
    makeMPPiece($room, $owner, 'tracked', ['type' => '.']);

    $this->postJson('/tetris-mp/' . $room->id . '/save', mpSavePayload(['name' => 'Hijacked']))
        ->assertStatus(401);
    $this->postJson('/tetris-mp/' . $room->id . '/save-tracked', ['trackedCells' => json_encode([])])
        ->assertStatus(401);

    expect($room->fresh()->name)->toBe('Original');
    expect($room->pieces()->where('section', 'tracked')->count())->toBe(1);
    Event::assertNotDispatched(\App\Events\Tetris\UpdateBoard::class);
    Event::assertNotDispatched(\App\Events\Tetris\UpdateTrackedCells::class);
});

test('save room and save tracked reject users who are not in the room', function () {
    $owner = makeMPUser();
    $stranger = makeMPUser();
    $room = makeMPRoom($owner, ['name' => 'Original']);
    makeMPPiece($room, $owner, 'tracked', ['type' => '.']);

    $this->actingAs($stranger)->postJson('/tetris-mp/' . $room->id . '/save', mpSavePayload(['name' => 'Hijacked']))
        ->assertStatus(403);
    $this->actingAs($stranger)->postJson('/tetris-mp/' . $room->id . '/save-tracked', ['trackedCells' => json_encode([])])
        ->assertStatus(403);

    expect($room->fresh()->name)->toBe('Original');
    expect($room->pieces()->where('section', 'tracked')->count())->toBe(1);
    Event::assertNotDispatched(\App\Events\Tetris\UpdateBoard::class);
    Event::assertNotDispatched(\App\Events\Tetris\UpdateTrackedCells::class);
});

test('auth is checked before validation on save room', function () {
    $owner = makeMPUser();
    $stranger = makeMPUser();
    $room = makeMPRoom($owner);

    $this->postJson('/tetris-mp/' . $room->id . '/save', [])->assertStatus(401);
    $this->actingAs($stranger)->postJson('/tetris-mp/' . $room->id . '/save', [])->assertStatus(403);
});

test('the owner can save without having joined as a player', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);
    expect($room->players()->count())->toBe(0);

    $this->actingAs($owner)->post('/tetris-mp/' . $room->id . '/save', mpSavePayload(['name' => 'Renamed']))
        ->assertStatus(200);
    $this->actingAs($owner)->post('/tetris-mp/' . $room->id . '/save-tracked', ['trackedCells' => json_encode([['x' => 1, 'y' => 1]])])
        ->assertStatus(200);

    expect($room->fresh()->name)->toBe('Renamed');
});

test('only the owner can clear the board with clearAll', function () {
    $owner = makeMPUser();
    $player = makeMPUser();
    $room = makeMPRoom($owner, ['mode' => 'vs']);
    $room->players()->create(['user_id' => $player->id, 'color' => '#00ff00']);
    makeMPPiece($room, $owner, 'tracked', ['type' => '.']);
    makeMPPiece($room, $owner, 'ghost', ['type' => 'o']);

    $this->actingAs($player)->postJson('/tetris-mp/' . $room->id . '/save', mpSavePayload([
        'mode' => 'vs',
        'clearAll' => 'true',
    ]))->assertStatus(403);

    expect($room->pieces()->where('user_id', $owner->id)->count())->toBe(2);
    Event::assertNotDispatched(\App\Events\Tetris\UpdateBoard::class);

    // a normal save from the same player still works
    $this->actingAs($player)->post('/tetris-mp/' . $room->id . '/save', mpSavePayload([
        'mode' => 'vs',
        'clearAll' => 'false',
    ]))->assertStatus(200);
});

test('non-owner saves keep the room settings but still save their board', function () {
    $owner = makeMPUser();
    $player = makeMPUser();
    $room = makeMPRoom($owner, ['name' => 'Original', 'mode' => 'vs', 'seed' => '12345']);
    $room->players()->create(['user_id' => $player->id, 'color' => '#00ff00']);
    $before = $room->fresh()->only(['name', 'seed', 'mode', 'dexes', 'selection_type', 'extraOptions']);
    makeMPPiece($room, $owner, 'ghost', ['type' => 'o']);

    $this->actingAs($player)->post('/tetris-mp/' . $room->id . '/save', mpSavePayload([
        'name'          => 'Hijacked',
        'seed'          => '999',
        'mode'          => 'coop',
        'pokedex'       => json_encode(['johto']),
        'selectionType' => 'single',
        'perRow'        => '3',
        'cellSize'      => 10,
        'history'       => json_encode([['type' => 'o', 'rotation' => 0, 'x' => 1, 'y' => 1, 'username' => $player->username]]),
        'trackedCells'  => json_encode([['x' => 5, 'y' => 5]]),
    ]))->assertStatus(200);

    expect($room->fresh()->only(['name', 'seed', 'mode', 'dexes', 'selection_type', 'extraOptions']))->toBe($before);

    // their history and tracked cells are still saved, using the room's real mode (vs = per player)
    expect($room->pieces()->where('section', 'history')->pluck('user_id')->all())->toBe([(string) $player->id]);
    expect($room->pieces()->where('section', 'tracked')->pluck('user_id')->all())->toBe([(string) $player->id]);

    // the sent seed was ignored, so the board didn't change and ghosts survive
    expect($room->pieces()->where('section', 'ghost')->count())->toBe(1);
    Event::assertDispatched(\App\Events\Tetris\UpdateBoard::class, fn ($e) => $e->clearGhosts === false && $e->objRoom->name === 'Original');
});

test('the owner can still change room settings', function () {
    $owner = makeMPUser();
    $player = makeMPUser();
    $room = makeMPRoom($owner);
    $room->players()->create(['user_id' => $player->id, 'color' => '#00ff00']);
    $room->players()->create(['user_id' => $owner->id, 'color' => '#ff0000']);

    $this->actingAs($owner)->post('/tetris-mp/' . $room->id . '/save', mpSavePayload(['name' => 'Renamed', 'seed' => '777']))
        ->assertStatus(200);

    expect($room->fresh()->only(['name', 'seed']))->toEqual(['name' => 'Renamed', 'seed' => 777]);
});

// --- Tracked cells ---

test('save tracked cells in coop replaces all tracked cells under the owner and broadcasts', function () {
    $owner = makeMPUser();
    $player = makeMPUser();
    $room = makeMPRoom($owner);
    $room->players()->create(['user_id' => $player->id, 'color' => '#00ff00']);
    makeMPPiece($room, $player, 'tracked', ['type' => '.', 'x' => 9]);

    $cells = [['x' => 1, 'y' => 2], ['x' => 3, 'y' => 4]];
    $this->actingAs($player)->post('/tetris-mp/' . $room->id . '/save-tracked', [
        'trackedCells' => json_encode($cells),
    ])->assertStatus(200)->assertJson(['message' => 'Tracked cells saved']);

    $tracked = $room->pieces()->where('section', 'tracked')->get();
    expect($tracked)->toHaveCount(2);
    expect($tracked->pluck('user_id')->unique()->all())->toBe([(string) $owner->id]);

    Event::assertDispatched(\App\Events\Tetris\UpdateTrackedCells::class, fn ($e) => $e->room === (string) $room->id && $e->trackedCells === $cells);
});

test('save tracked cells in vs only touches the requesting player\'s cells', function () {
    $owner = makeMPUser();
    $player = makeMPUser();
    $room = makeMPRoom($owner, ['mode' => 'vs']);
    $room->players()->create(['user_id' => $player->id, 'color' => '#00ff00']);
    makeMPPiece($room, $owner, 'tracked', ['type' => '.', 'x' => 7]);
    makeMPPiece($room, $player, 'tracked', ['type' => '.', 'x' => 8]);

    $this->actingAs($player)->post('/tetris-mp/' . $room->id . '/save-tracked', [
        'trackedCells' => json_encode([]),
    ])->assertStatus(200);

    expect($room->pieces()->where('section', 'tracked')->pluck('user_id')->all())->toBe([(string) $owner->id]);
});

// --- Add / remove cells ---

test('adding a cell stores it under the matching player and broadcasts NewCell', function () {
    $owner = makeMPUser(['username' => 'cellowner']);
    $player = makeMPUser(['username' => 'cellplayer']);
    $room = makeMPRoom($owner);
    $room->players()->create(['user_id' => $player->id, 'color' => '#123456']);

    $this->actingAs($player)->post('/tetris-mp/' . $room->id . '/add-new-cell', [
        'type' => 'l', 'x' => 2, 'y' => 3, 'rotation' => 1, 'username' => 'cellplayer',
    ])->assertStatus(200);

    expect($room->pieces()->where('section', 'history')->first()->user_id)->toBe((string) $player->id);
    Event::assertDispatched(\App\Events\Tetris\NewCell::class, fn ($e) => $e->cell['type'] === 'l' && $e->cell['x'] === 2);
});

test('removing the last cell broadcasts the remaining history', function () {
    $owner = makeMPUser(['username' => 'removeowner']);
    $room = makeMPRoom($owner);
    makeMPPiece($room, $owner, 'history', ['x' => 1, 'created_at' => now()->subMinute()]);
    makeMPPiece($room, $owner, 'history', ['x' => 2]);

    $this->actingAs($owner)->post('/tetris-mp/' . $room->id . '/remove-last-cell')->assertStatus(200);

    expect($room->pieces()->where('section', 'history')->pluck('x')->all())->toBe([1]);
    Event::assertDispatched(\App\Events\Tetris\UpdateHistory::class, fn ($e) => count($e->history) === 1
        && $e->history[0]['x'] === 1
        && $e->history[0]['username'] === 'removeowner');
});

test('removing the last cell on an empty board still succeeds', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);

    $this->actingAs($owner)->post('/tetris-mp/' . $room->id . '/remove-last-cell')->assertStatus(200);
    Event::assertDispatched(\App\Events\Tetris\UpdateHistory::class, fn ($e) => $e->history === []);
});

// --- Update player ---

test('update player validates input', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);

    $this->actingAs($owner)
        ->postJson('/tetris-mp/' . $room->id . '/update-player', [])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['username', 'color'], 'errors');
});

test('update player fails for a username not in the room', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);

    $this->actingAs($owner)
        ->postJson('/tetris-mp/' . $room->id . '/update-player', ['username' => 'ghostuser', 'color' => '#fff'])
        ->assertStatus(500);
    Event::assertNotDispatched(\App\Events\Tetris\UpdateUsers::class);
});

// --- Interaction sync ---

test('interaction sync requires auth', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);

    $this->postJson('/tetris-mp/' . $room->id . '/interaction-sync', [])->assertStatus(401);
    Event::assertNotDispatched(\App\Events\Tetris\InteractionSync::class);
});

test('interaction sync relays the player\'s hover state to spectators', function () {
    $owner = makeMPUser(['username' => 'syncer']);
    $room = makeMPRoom($owner);

    $this->actingAs($owner)->postJson('/tetris-mp/' . $room->id . '/interaction-sync', [
        'hoverCell' => ['x' => 1, 'y' => 2],
        'searchText' => 'pika',
        'highlightedCells' => [['x' => 1, 'y' => 2]],
        'pieceSelection' => '2',
    ])->assertStatus(200)->assertJson(['ok' => true]);

    Event::assertDispatched(\App\Events\Tetris\InteractionSync::class, fn ($e) => $e->room === (string) $room->id
        && $e->username === 'syncer'
        && $e->hoverCell === ['x' => 1, 'y' => 2]
        && $e->searchText === 'pika'
        && $e->pieceSelection === 2
        && $e->pieceGeneration === null);
});

// --- Ghost pieces (edge cases) ---

test('saving ghost pieces is private and broadcasts nothing', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);

    $this->actingAs($owner)->post('/tetris-mp/' . $room->id . '/save-ghosts', [
        'ghostPieces' => json_encode([['type' => 'o', 'rotation' => 0, 'x' => 1, 'y' => 1]]),
    ])->assertStatus(200);

    foreach ([
        \App\Events\Tetris\UpdateBoard::class,
        \App\Events\Tetris\NewCell::class,
        \App\Events\Tetris\UpdateHistory::class,
        \App\Events\Tetris\UpdateTrackedCells::class,
        \App\Events\Tetris\InteractionSync::class,
    ] as $event) {
        Event::assertNotDispatched($event);
    }
});

test('saving an empty or malformed ghost list clears the user\'s ghosts', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);

    foreach ([json_encode([]), 'not json'] as $payload) {
        makeMPPiece($room, $owner, 'ghost');
        $this->actingAs($owner)->post('/tetris-mp/' . $room->id . '/save-ghosts', [
            'ghostPieces' => $payload,
        ])->assertStatus(200);
        expect($room->pieces()->where('section', 'ghost')->count())->toBe(0);
    }
});

test('saving ghost pieces rejects negative coords and oversized lists', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);
    $url = '/tetris-mp/' . $room->id . '/save-ghosts';

    $this->actingAs($owner)->postJson($url, [
        'ghostPieces' => json_encode([['type' => 'o', 'rotation' => 0, 'x' => -1, 'y' => 0]]),
    ])->assertStatus(422);

    $this->actingAs($owner)->postJson($url, [
        'ghostPieces' => json_encode(array_fill(0, 501, ['type' => '.', 'rotation' => 0, 'x' => 0, 'y' => 0])),
    ])->assertStatus(422);

    expect($room->pieces()->where('section', 'ghost')->count())->toBe(0);
});

test('ghost pieces come back in the order they were placed', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);

    $ghosts = [
        ['type' => 'i', 'rotation' => 1, 'x' => 0, 'y' => 0],
        ['type' => 'z', 'rotation' => 0, 'x' => 5, 'y' => 5],
        ['type' => 't', 'rotation' => 3, 'x' => 2, 'y' => 8],
    ];
    $this->actingAs($owner)->post('/tetris-mp/' . $room->id . '/save-ghosts', [
        'ghostPieces' => json_encode($ghosts),
    ])->assertStatus(200);

    expect($room->fresh()->toStateArray($owner->id)['ghostPieces'])->toBe($ghosts);
});

// --- Cleanup command ---

test('tetris:cleanup removes inactive rooms with their pieces and players', function () {
    $owner = makeMPUser();
    $stale = makeMPRoom($owner);
    $fresh = makeMPRoom($owner);
    $stale->players()->create(['user_id' => $owner->id, 'color' => '#fff']);
    makeMPPiece($stale, $owner, 'history');
    makeMPPiece($stale, $owner, 'ghost');
    Room::whereKey($stale->id)->update(['updated_at' => now()->subDays(11)]);

    $this->artisan('tetris:cleanup')
        ->expectsOutputToContain('Cleaned up 1 inactive room(s).')
        ->assertExitCode(0);

    expect(Room::find($stale->id))->toBeNull();
    expect(Room::find($fresh->id))->not->toBeNull();
    expect(RoomPiece::where('room_id', $stale->id)->count())->toBe(0);
    expect(RoomPlayer::where('room_id', $stale->id)->count())->toBe(0);
});

test('tetris:cleanup respects --days and reports when nothing is stale', function () {
    $owner = makeMPUser();
    $room = makeMPRoom($owner);
    Room::whereKey($room->id)->update(['updated_at' => now()->subDays(3)]);

    $this->artisan('tetris:cleanup')
        ->expectsOutputToContain('No rooms inactive for 10+ days.')
        ->assertExitCode(0);
    expect(Room::find($room->id))->not->toBeNull();

    $this->artisan('tetris:cleanup', ['--days' => 2])->assertExitCode(0);
    expect(Room::find($room->id))->toBeNull();
});
