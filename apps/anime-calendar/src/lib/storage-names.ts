const animals: Record<string, string[]> = {
    A:["Albatross","Alligator","Alpaca","Antelope"], B:["Badger","Barracuda","Bison","Bobcat"],
    C:["Camel","Capybara","Cardinal","Cheetah","Chimpanzee","Cobra","Crab"], D:["Deer","Dingo","Dolphin","Dugong"],
    E:["Eagle","Echidna","Elephant","Ermine"], F:["Falcon","Ferret","Flamingo","Fox"],
    G:["Gecko","Giraffe","Goat","Gorilla"], H:["Hare","Hedgehog","Heron","Hyena"],
    I:["Ibis","Ibex","Iguana","Impala"], J:["Jackal","Jaguar","Jay","Jellyfish"],
    K:["Kakapo","Kangaroo","Kingfisher","Koala"], L:["Lemur","Leopard","Lion","Lynx"],
    M:["Macaw","Manta Ray","Meerkat","Moose"], N:["Narwhal","Nautilus","Newt","Numbat"],
    O:["Ocelot","Octopus","Orca","Otter"], P:["Panda","Penguin","Platypus","Puffin"],
    Q:["Quail","Quelea","Quetzal","Quokka"], R:["Rabbit","Raccoon","Raven","Rhino"],
    S:["Salamander","Seal","Sloth","Swan"], T:["Tapir","Tiger","Toucan","Turtle"],
    U:["Uakari","Umbrellabird","Urial"], V:["Vicuna","Viper","Vole","Vulture"],
    W:["Wallaby","Walrus","Wombat","Woodpecker"], X:["X-ray Tetra","Xantus's Hummingbird","Xenops"],
    Y:["Yak","Yellowhammer","Yeti Crab"], Z:["Zander","Zebra","Zebra Finch","Zebu"]
  };
export function suggestStorageName(letter: string, linux: boolean, existing: string[], current: string) {
  const initials = new Set(existing.map(name => name[0]?.toUpperCase()));
  const names = linux
    ? Object.entries(animals).filter(([initial]) => !initials.has(initial)).flatMap(([, names]) => names)
    : animals[letter[0]?.toUpperCase()] ?? [];
  const alternatives = names.filter(name => name !== current && !existing.includes(name));
  return alternatives[Math.floor(Math.random() * alternatives.length)] ?? "";
}
