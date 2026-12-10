<?php

use App\Models\User;
use Illuminate\Support\Str;

function makeUser(array $attributes = []): User
{
    $user = new User();
    $user->id = $attributes['id'] ?? Str::uuid();
    $user->auth_id = $attributes['auth_id'] ?? (string) rand(100000000, 999999999);
    $user->username = $attributes['username'] ?? 'testuser';
    $user->email = $attributes['email'] ?? 'test@example.com';
    $user->save();

    return $user;
}

test('tetris index page loads', function () {
    $response = $this->get('/tetris');

    $response->assertStatus(200);
});

test('tetris index returns inertia page with pokedex data', function () {
    $response = $this->get('/tetris');

    $response->assertStatus(200);
    $response->assertInertia(fn ($page) => $page
        ->component('Pages/Tetris', false)
        ->has('pokedexData')
    );
});

test('tetris test board loads without a shape', function () {
    $this->get('/tetris/test')
        ->assertStatus(200)
        ->assertInertia(fn ($page) => $page
            ->component('Tetris/TestBoard', false)
            ->where('shape', null)
            ->where('shapes', ['triangle', 'diamond', 'donut', 'crazy'])
            ->where('perRow', 15)
            ->where('seed', 42)
        );
});

test('tetris test board loads each known shape', function (string $shape) {
    $this->get('/tetris/test/' . $shape)
        ->assertStatus(200)
        ->assertInertia(fn ($page) => $page->where('shape', $shape));
})->with(['triangle', 'diamond', 'donut', 'crazy']);

test('tetris test board 404s for an unknown shape', function () {
    $this->get('/tetris/test/hexagon')->assertStatus(404);
});
