// Chapters of 12 pictures. Names match folders in Microsoft's MIT-licensed Fluent Emoji set.
// `a|b` renames the picture shown to players.
export const CHAPTERS = [
  { name: 'Meadow', sky: 'day', art: ['Mushroom', 'Rose|Red Tulip', 'Frog', 'Sunflower', 'Honeybee', 'Lady beetle|Ladybird', 'Four leaf clover|Lucky Clover', 'Snail', 'Rabbit face|Bunny', 'Cherry blossom|Pink Blossom', 'Hedgehog', 'Butterfly'] },
  { name: 'Orchard', sky: 'mint', art: ['Red apple|Apple', 'Mango', 'Cherries', 'Lemon', 'Strawberry', 'Pear', 'Watermelon', 'Peach', 'Tangerine|Orange', 'Kiwi fruit|Kiwi', 'Avocado', 'Pineapple'] },
  { name: 'Lagoon', sky: 'sea', art: ['Jellyfish', 'Crab', 'Turtle', 'Octopus', 'Spouting whale|Whale', 'Tropical fish|Reef Fish', 'Shark', 'Otter', 'Whale|Baby Whale', 'Dolphin', 'Lobster', 'Squid'] },
  { name: 'Bakery', sky: 'pink', art: ['Doughnut', 'Cookie', 'Cupcake', 'Lollipop', 'Ice cream|Sundae', 'Custard', 'Shortcake', 'Pancakes', 'Birthday cake', 'Soft ice cream|Soft Serve', 'Pie', 'Waffle'] },
  { name: 'Farmyard', sky: 'day', art: ['Front-facing baby chick|Chick', 'Pig face|Piglet', 'Cow face|Cow', 'Carrot', 'Tractor', 'Ewe|Sheep', 'Duck', 'Horse face|Pony', 'Ear of corn|Sweetcorn', 'Rooster', 'Dog face|Puppy', 'Goat'] },
  { name: 'Stargazer', sky: 'night', art: ['Star', 'Rocket', 'Ringed planet|Ringed Planet', 'Alien', 'Crescent moon', 'Robot', 'Flying saucer|Saucer', 'Globe showing europe-africa|Home Planet', 'Comet', 'Telescope', 'Shooting star', 'Full moon face|Moon Face'] },
  { name: 'Jungle', sky: 'mint', art: ['Lion', 'Monkey face|Monkey', 'Palm tree', 'Parrot', 'Tiger face|Tiger', 'Elephant', 'Snake', 'Sloth', 'Giraffe', 'T-rex|Dinosaur', 'Gorilla', 'Leopard'] },
  { name: 'Snowfall', sky: 'dusk', art: ['Snowman', 'Penguin', 'Christmas tree|Pine Lights', 'Gloves|Mittens', 'Snow-capped mountain|Snowy Peak', 'Polar bear', 'Scarf', 'Hot beverage|Hot Cocoa', 'Seal', 'Ice skate', 'Candle', 'Wrapped gift|Present'] },
  { name: 'Journey', sky: 'day', art: ['Automobile|Little Car', 'Sailboat', 'Bus', 'Helicopter', 'Fire engine', 'Hot springs', 'Locomotive', 'Taxi', 'Tram car|Tram', 'Racing car', 'Motor scooter|Scooter', 'Airplane'] },
  { name: 'Woodland', sky: 'peach', art: ['Fox', 'Maple leaf', 'Owl', 'Bear', 'Evergreen tree', 'Raccoon', 'Chestnut', 'Deer', 'Beaver', 'Chipmunk', 'Wolf', 'Badger'] },
  { name: 'Bandstand', sky: 'lilac', art: ['Guitar', 'Drum', 'Trumpet', 'Headphone|Headphones', 'Accordion', 'Violin', 'Microphone', 'Musical keyboard|Piano', 'Saxophone', 'Radio', 'Banjo', 'Maracas'] },
  { name: 'Diner', sky: 'pink', art: ['Hamburger|Burger', 'Pizza', 'French fries|Fries', 'Sushi', 'Popcorn', 'Taco', 'Bubble tea', 'Hot dog', 'Cooking|Fried Egg', 'Bento box', 'Sandwich', 'Pretzel'] },
  { name: 'Fairytale', sky: 'dusk', art: ['Castle', 'Unicorn', 'Crown', 'Dragon face|Dragon', 'Ghost', 'Crystal ball', 'Gem stone|Gemstone', 'Shield', 'Magic wand', 'Phoenix bird|Phoenix', 'Key', 'Crossed swords'] },
  { name: 'Desert', sky: 'peach', art: ['Cactus', 'Camel', 'Compass', 'Desert', 'Scorpion', 'Cowboy hat face|Cowpoke', 'Sun with face|Smiling Sun', 'Hot pepper|Chilli', 'Amphora', 'Llama', 'Bison', 'Hut'] },
  { name: 'Toybox', sky: 'lilac', art: ['Teddy bear', 'Balloon', 'Kite', 'Video game|Gamepad', 'Puzzle piece', 'Yo-yo', 'Carousel horse|Carousel', 'Game die|Dice', 'Nesting dolls', 'Roller skate', 'Joystick', 'Artist palette|Paints'] },
  { name: 'Aviary', sky: 'day', art: ['Flamingo', 'Swan', 'Peacock', 'Hatching chick|Hatchling', 'Eagle', 'Goose', 'Dodo', 'Turkey', 'Dove', 'Bird|Bluebird', 'Nest with eggs|Nest', 'Feather'] },
  { name: 'Cosy home', sky: 'peach', art: ['House', 'Potted plant|Houseplant', 'Teapot', 'Couch and lamp|Sofa', 'Alarm clock', 'Television', 'Cat face|Kitten', 'Window', 'Bed', 'Broom', 'Toolbox', 'Light bulb'] },
  { name: 'Seaside', sky: 'sea', art: ['Beach with umbrella|Beach Day', 'Desert island|Island', 'Coconut', 'Tropical drink', 'Anchor', 'Ring buoy|Life Ring', 'Shaved ice', 'Sunglasses', 'Diving mask', 'Thong sandal|Flip-flop', 'Coral', 'Speedboat'] },
  { name: 'Festival', sky: 'night', art: ['Confetti ball', 'Party popper', 'Circus tent|Big Top', 'Ferris wheel', 'Red paper lantern|Paper Lantern', 'Trophy', 'Jack-o-lantern|Pumpkin', 'Mirror ball|Disco Ball', 'Firecracker', 'Top hat', 'Candy', 'Performing arts|Theatre'] },
  { name: 'Weather', sky: 'dusk', art: ['Rainbow', 'Umbrella with rain drops|Umbrella', 'Sun behind cloud|Sunny Spells', 'Cloud with lightning|Storm', 'Volcano', 'Sun behind rain cloud|Sun Shower', 'High voltage|Lightning', 'Snowflake', 'Cloud with rain|Drizzle', 'Mountain', 'Sunrise over mountains|Sunrise', 'Cloud with snow|Snow Cloud'] },
];

export const DAILY = ['Koala', 'Panda', 'Pig', 'Cat', 'Mouse face|Mouse', 'Hamster', 'Kangaroo', 
  'Rhinoceros', 'Zebra', 'Sauropod|Longneck', 'Bug|Caterpillar', 'Beetle', 'Hibiscus', 'Bouquet',
  'Banana', 'Tomato', 'Eggplant|Aubergine', 'Broccoli', 'Cheese wedge|Cheese', 'Chocolate bar', 'Honey pot',
  'Backpack', 'Camera', 'Books', 'Umbrella', 'Bell', 'Soccer ball|Football', 'Basketball', 'Skateboard', 'Boomerang',
  'Canoe', 'Tent', 'Camping', 'National park', 'Delivery truck', 'Police car', 'Bullet train', 'Bicycle', 'Parachute', 'Lotus',
  'Hippopotamus|Hippo', 'Poodle', 'Skunk', 'Mammoth', 'Moose', 'Donkey', 'Fish', 'Goblin|Mask', 'Ogre|Festival Mask', 'Sports medal|Medal', 'Strawberry|Berry Patch', 'Snail|Garden Snail', 'Croissant', 'Grapes', 'Tulip'];
