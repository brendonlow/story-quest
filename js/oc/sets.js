/* Story Quest: OC Trainer practice sets. Original texts in the style of the reading section of the NSW OC Placement Test. */
(function () {
  'use strict';
  var SQ = window.SQ = window.SQ || {};
  SQ.oc = SQ.oc || {};

  SQ.oc.sets = [
    /* ================================ SET 1 ================================ */
    {
      id: 'oc-1',
      title: 'Curtain Up',
      emoji: '🎭',
      parts: [
        {
          type: 'mc',
          kind: 'fiction',
          title: 'The Dragon’s Lines',
          intro: 'Ivy’s class is putting on a play, and Ivy did not get the part she wanted.',
          text: [
            'Ivy had wanted to be the dragon from the very first day Ms Okafor mentioned the play. The dragon got a green cape covered in cardboard scales, a roar that rattled the windows of the hall and, best of all, the final scene. Instead, Ivy had been cast as Narrator Number Two, which meant standing at the side of the stage in a plain black T-shirt, saying things like, “And so the long night passed.”',
            'The dragon was Mateo. Now, three days before the performance, he was sitting on the bottom step of the stage, turning his script over and over in his hands as if the words might fall out of it.',
            '“I keep forgetting the part after the riddle,” he muttered. “Everyone’s going to laugh, and not in the good way.”',
            'Ivy felt something sharp twist inside her. She knew the part after the riddle. In fact, she knew every one of the dragon’s lines, because she had been practising them in front of her bedroom mirror for a fortnight, wearing a beach towel for a cape, long after she had been told the part belonged to someone else.',
            'For a moment she said nothing. Then she sat down beside him.',
            '“It goes, ‘Clever traveller, you may pass, but leave your boots upon the grass,’” she said. “Say the bit about the boots really slowly, then stamp. People remember a stamp.”',
            'Mateo tried it. The stamp echoed around the empty hall like a door slamming, and he grinned for the first time all week.',
            '“How do you even know that?” he asked.',
            'Ivy shrugged and studied her shoelaces. “I’ve got a good memory,” she said.'
          ],
          questions: [
            {
              q: 'Why does Ivy know every one of the dragon’s lines?',
              options: [
                'Ms Okafor had asked her to help Mateo learn his part.',
                'She had heard Mateo practising them every day in the hall.',
                'She still wished the part was hers, so she practised it.',
                'The narrators had to learn every line in the play by heart.'
              ],
              answer: 2,
              skill: 'inference',
              explain: 'She practised in front of her mirror with a towel for a cape “long after she had been told the part belonged to someone else”. She still wanted to be the dragon.'
            },
            {
              q: 'Why does Ivy say, “I’ve got a good memory,” at the end?',
              options: [
                'She does not want Mateo to find out she practised his part.',
                'She wants Mateo to think she is much cleverer than he is.',
                'She is hinting that she should have been chosen as the dragon.',
                'She is annoyed that Mateo has asked her such a silly question.'
              ],
              answer: 0,
              skill: 'inference',
              explain: 'She shrugs and studies her shoelaces instead of looking at him. She is hiding the real reason, which is all that secret practice.'
            },
            {
              q: 'Ivy “had been cast as Narrator Number Two”. What does cast mean here?',
              options: [
                'thrown away without any care',
                'left out of the main group',
                'shaped by pouring into a mould',
                'given a particular part in a play'
              ],
              answer: 3,
              skill: 'vocab',
              explain: 'The sentence is about which part Ivy will play. Being cast as Narrator Number Two means being given that part.'
            },
            {
              q: 'What advice does Ivy give Mateo?',
              options: [
                'Practise the lines in front of a mirror at home.',
                'Say the line about the boots slowly, then stamp.',
                'Roar as loudly as he can straight after the riddle.',
                'Read the script over and over until it sticks.'
              ],
              answer: 1,
              skill: 'detail',
              explain: 'Ivy says, “Say the bit about the boots really slowly, then stamp.” The mirror is what Ivy did herself, not her advice to Mateo.'
            },
            {
              q: 'Why does the writer begin by describing the cape, the roar and the final scene?',
              options: [
                'To show why Ivy wanted to play the dragon so badly.',
                'To explain to the reader how the play is going to end.',
                'To show that the dragon is the hardest part to learn.',
                'To describe the costumes that Ms Okafor has made.'
              ],
              answer: 0,
              skill: 'purpose',
              explain: 'The list ends with “best of all”, which is how Ivy sees it. It shows everything she was hoping for, so we understand her disappointment.'
            }
          ]
        },
        {
          type: 'mc',
          kind: 'poem',
          title: 'Before the Storm',
          intro: 'A poem about a hot summer afternoon in the suburbs.',
          stanzas: [
            [
              'All afternoon the heat has sat on our street',
              'like a fat dog that will not move off the couch.',
              'The magpies perch with their beaks open, saying nothing.',
              'Even the footpath looks tired.'
            ],
            [
              'Then the sky in the west turns the colour of an old bruise.',
              'The gum trees start whispering among themselves,',
              'turning their leaves silver side up,',
              'as if they have heard a rumour.'
            ],
            [
              'Mum unpegs the washing at a run.',
              'The first drops land fat and far apart,',
              'each one a coin tossed on the hot tin roof,',
              'and the whole street smells of wet dust.'
            ],
            [
              'Then it comes all at once, a drum roll, a roar,',
              'and the gutters gargle and sing.',
              'Later, cool air wanders in through the flyscreen',
              'and the house breathes out.'
            ]
          ],
          questions: [
            {
              q: 'The heat “has sat on our street like a fat dog that will not move off the couch”. What does this suggest about the heat?',
              options: [
                'It is friendly and comfortable, like a family pet.',
                'It is heavy and seems as if it will never leave.',
                'It arrived suddenly and with a great deal of noise.',
                'It is lazy, so it is likely to fall asleep soon.'
              ],
              answer: 1,
              skill: 'language',
              explain: 'A fat dog that will not move is heavy and stubborn. The heat presses down on the street and stays “all afternoon”.'
            },
            {
              q: 'The gum trees are “whispering among themselves … as if they have heard a rumour”. What does this suggest?',
              options: [
                'Neighbours are chatting quietly in the shade of the trees.',
                'The trees are drying out and dropping all their leaves.',
                'The wind is so loud that it is hard to hear anything.',
                'The trees seem to sense that something is coming.'
              ],
              answer: 3,
              skill: 'language',
              explain: 'A rumour is news that has not arrived yet. The rustling trees seem to know the storm is coming, and in the next stanza it does.'
            },
            {
              q: '“The gutters gargle and sing.” What does gargle mean here?',
              options: [
                'wash something out with water',
                'fill up with leaves and twigs',
                'make a bubbling, gurgling sound',
                'spill over and flood the yard'
              ],
              answer: 2,
              skill: 'vocab',
              explain: 'Gargle is paired with sing, so it is a sound: the rain rushing through the gutters makes a bubbling noise.'
            },
            {
              q: 'How does the mood change from the first stanza to the last two lines?',
              options: [
                'From calm and happy to frightened and tense',
                'From heavy and sticky to cool and relieved',
                'From noisy and busy to silent and empty',
                'From fresh and cool to hot and sticky'
              ],
              answer: 1,
              skill: 'inference',
              explain: 'At first everything is worn out by the heat. At the end “cool air wanders in” and the house “breathes out”, like a sigh of relief.'
            }
          ]
        },
        {
          type: 'gaps',
          title: 'Eight Arms, Three Hearts',
          intro: 'Five sentences have been taken out of this article about octopuses. Choose the sentence that fits each gap. There is one sentence you will not need.',
          text: [
            'Imagine an animal with no bones, blue blood and three hearts. It sounds like something invented for a science-fiction film, but it lives in oceans all over the world, including the rocky shores around Australia. It is the octopus.',
            'Let’s start with those hearts. Two of them have one simple job: pumping blood through the gills, where the octopus takes in oxygen from the water. [[1]] The blood itself is blue, because it carries oxygen using copper instead of the iron that makes our blood red.',
            'Having no bones is useful too. The only really hard part of an octopus’s body is its beak, which it uses to crack open crabs and shellfish. [[2]] This makes octopuses famous escape artists. In aquariums, some have slipped out of their tanks through tiny holes or pushed up lids that were not fastened properly.',
            'An octopus is also a master of disguise. Its skin is packed with thousands of tiny sacs of colour, which it can stretch or squeeze in a fraction of a second. [[3]] Some octopuses can even raise little bumps on their skin, so that they look like rough rock or a clump of seaweed.',
            'Perhaps most surprising of all is how clever octopuses seem to be. [[4]] In the wild, one kind of octopus has been filmed carrying halves of coconut shells across the sea floor, then hiding between them when danger comes near. [[5]]',
            'So the next time you peer into a rock pool, look carefully. Something with three hearts might be looking back at you.'
          ],
          options: [
            { id: 'A', text: 'In experiments, they have learnt to unscrew the lid of a jar to reach a crab inside.' },
            { id: 'B', text: 'By doing this, it can turn red, brown, speckled or almost white, and blend into the rock or sand beneath it.' },
            { id: 'C', text: 'Many people call the octopus’s arms tentacles, but scientists say they are not the same thing.' },
            { id: 'D', text: 'The third pumps it around the rest of the body.' },
            { id: 'E', text: 'Carrying an object around like this, ready to use later, is one reason scientists think octopuses are among the cleverest animals without a backbone.' },
            { id: 'F', text: 'As a result, an octopus can squeeze through any gap that is bigger than this beak.' }
          ],
          answers: { '1': 'D', '2': 'F', '3': 'B', '4': 'A', '5': 'E' },
          explain: {
            '1': '“Two of them” have one job, so the next sentence should tell us about “the third” heart.',
            '2': '“This beak” points back to the beak in the sentence before, and squeezing through gaps is what makes octopuses “escape artists” in the sentence after.',
            '3': '“By doing this” means stretching or squeezing the colour sacs, which is how the octopus changes colour to hide.',
            '4': 'The next sentence begins “In the wild”, which contrasts with experiments. Unscrewing a jar is also an example of being clever.',
            '5': '“Like this” points back to carrying the coconut shells, and the sentence finishes the paragraph about how clever octopuses are.'
          }
        },
        {
          type: 'match',
          title: 'Chook Talk',
          theme: 'Backyard chickens',
          intro: 'Read the four texts about keeping chickens, then answer the questions. Each text may be used more than once.',
          texts: [
            {
              label: 'A',
              title: 'Diary',
              text: 'Sunday 9 March. When Mum said we were getting chooks, I groaned. I thought chickens were just eggs with legs: noisy, smelly and about as interesting as a letterbox. Well, I was wrong. Pickles follows me round the yard like a tiny feathered security guard. Mrs Fluff sunbathes with one wing stuck out, as if she is showing off her armpit. Noodle, the smallest, has worked out how to open the feed bin. I spent the whole afternoon just watching them. Don’t tell Mum.'
            },
            {
              label: 'B',
              title: 'Keeping Poultry',
              text: 'Residents of Wattle Grove may keep up to six hens on a suburban block without a permit. Roosters are not permitted in residential areas, as their crowing can disturb neighbours. Coops must be kept clean, dry and safe from foxes, and must not be placed against a shared fence. Feed should be stored in sealed containers so that it does not attract rats. If you wish to keep a larger flock or other birds, please contact us before buying. Wattle Grove Council'
            },
            {
              label: 'C',
              title: 'Note to a neighbour',
              text: 'Dear Mr Abbott, I am very sorry about the 4.30 am wake-up calls this week. When we bought Captain at the market, the man told us he was a hen. As you have probably noticed, he is not. We had no idea one small bird could be so loud. My uncle has a farm with plenty of space and no neighbours, and Captain is moving there on Saturday. Please accept these eggs from our other girls. From Zara at number 14'
            },
            {
              label: 'D',
              title: 'Lost Hen',
              text: 'LOST: ONE SMALL HEN. Her name is Dumpling. She is brown, or possibly more of a ginger colour, depending on the light. She went missing on Tuesday afternoon, or it might have been Wednesday morning, as nobody was home. We think she flew over the back fence, although she has never flown higher than a chair before. She may come when you call her name, but usually doesn’t. If you spot her, please knock at the green door, number 22. She likes sultanas.'
            }
          ],
          questions: [
            { q: 'Which writer seems least sure of the facts?', answer: 'D',
              explain: 'The writer is not sure of Dumpling’s colour, the day she went missing, or how she got out: “or possibly”, “or it might have been”, “We think”.' },
            { q: 'Which writer’s feelings about chickens have changed?', answer: 'A',
              explain: 'The writer groaned and thought chooks would be boring, but now says “I was wrong” and spends all afternoon watching them.' },
            { q: 'Which text was written by an organisation rather than by one person?', answer: 'B',
              explain: 'It is signed by Wattle Grove Council and says “contact us”. The other texts come from a child or a family.' },
            { q: 'Which writer is trying to make up for a problem?', answer: 'C',
              explain: 'Zara apologises for the early crowing, explains Captain is moving away, and sends eggs to make amends.' },
            { q: 'Which text is written by someone hoping that a stranger will help them?', answer: 'D',
              explain: 'It is a poster for anyone who spots the hen, asking them to knock at number 22. Text C is to a neighbour Zara knows, and it does not ask for help.' },
            { q: 'Which text would best help someone decide whether they may keep a rooster at home?', answer: 'B',
              explain: 'Text C is about a rooster, but only text B gives the rule: roosters are not permitted in residential areas.' }
          ]
        }
      ]
    },

    /* ================================ SET 2 ================================ */
    {
      id: 'oc-2',
      title: 'Market Morning',
      emoji: '🍋',
      parts: [
        {
          type: 'mc',
          kind: 'fiction',
          title: 'Grandma’s Glasses',
          intro: 'Jun helps his grandmother at her market stall every Saturday.',
          text: [
            'Every Saturday, Grandma Lin sold lemon cordial from a trestle table at the Riverside Market, and every Saturday Jun stood half a step behind her, stacking paper cups into towers and saying as little as possible. Talking to strangers made his ears go hot. Grandma talked enough for both of them anyway.',
            'This morning, however, she patted every pocket of her cardigan and frowned. “My reading glasses,” she said. “I must have left them in the car, and I can’t read a single price tag without them.” She pressed the cash tin into Jun’s hands. “You’re in charge. I’ll only be ten minutes.”',
            'Before Jun could argue, she was gone, weaving between the flower stall and the man who sold honey.',
            'The first customer was a woman with a pram and a very loud baby. Jun’s “Hello” came out as a squeak. He cleared his throat and tried again. He poured, counted the change twice and dropped only one coin. By the fourth customer, he had stopped squeaking. By the seventh, he had told a boy his own age that the cordial tasted “like sunshine, but sour”, and the boy had laughed and bought two.',
            'When Grandma finally returned, nearly forty minutes later, the tin was heavy and Jun’s ears were only slightly warm.',
            '“Did you find them?” he asked.',
            'Grandma smiled, reached into her cardigan pocket, the very first one she had patted, and slid the glasses onto her nose. “Would you look at that,” she said. “They were here all along.”'
          ],
          questions: [
            {
              q: 'Why did Grandma most likely leave Jun alone at the stall?',
              options: [
                'She really did need to fetch her glasses from the car.',
                'She wanted Jun to learn he could serve people alone.',
                'She wanted some time to look around the honey stall.',
                'She thought Jun was getting bored standing behind her.'
              ],
              answer: 1,
              skill: 'inference',
              explain: 'The glasses were in the first pocket she patted, and she stayed away far longer than ten minutes. She knew Jun was shy and gave him a chance to manage on his own.'
            },
            {
              q: 'How does Jun most likely feel by the time Grandma returns?',
              options: [
                'Cross that Grandma left him alone for so long',
                'Just as nervous as he was at the start',
                'Proud that he sold more cordial than Grandma',
                'More confident, though still a little shy'
              ],
              answer: 3,
              skill: 'inference',
              explain: 'His ears go hot when he talks to strangers. At the end they are “only slightly warm”, so he is much less nervous, but not completely relaxed.'
            },
            {
              q: 'Grandma was gone, “weaving between the flower stall and the man who sold honey”. What does weaving mean here?',
              options: [
                'moving in and out around things in the way',
                'making cloth by crossing threads together',
                'walking very slowly and carefully',
                'looking closely at things for sale'
              ],
              answer: 0,
              skill: 'vocab',
              explain: 'Grandma has to get past the stalls and people quickly, so she moves in and out between them, the way a thread goes in and out when you weave.'
            },
            {
              q: 'How long was Grandma actually away from the stall?',
              options: [
                'About ten minutes',
                'Nearly forty minutes',
                'The whole morning',
                'Until the fourth customer'
              ],
              answer: 1,
              skill: 'detail',
              explain: 'She said she would be ten minutes, but the text says she returned “nearly forty minutes later”.'
            },
            {
              q: 'Why does the writer tell us that Jun’s first “Hello” came out as a squeak?',
              options: [
                'To show that Jun had a sore throat that morning',
                'To show that the baby was much louder than Jun',
                'To show how nervous Jun was at the beginning',
                'To show that the customer could not hear him'
              ],
              answer: 2,
              skill: 'purpose',
              explain: 'Jun finds talking to strangers hard. The squeak shows his nerves at the start, so we notice the change when he stops squeaking later.'
            }
          ]
        },
        {
          type: 'mc',
          kind: 'poem',
          title: 'Low Tide',
          intro: 'A poem about exploring a rock pool at the beach.',
          stanzas: [
            [
              'When the sea goes out, it leaves things behind',
              'the way a busy person leaves a messy desk:',
              'a crab’s old coat, a ribbon of weed,',
              'a pool of sky in every rocky hollow.'
            ],
            [
              'I crouch above the biggest one.',
              'Anemones fold their fingers shut,',
              'small red purses with the money tucked inside.',
              'A periwinkle drags its little house along.'
            ],
            [
              'For a while this is a quiet city,',
              'its streets of sand, its gardens of green weed,',
              'its traffic slow as a Sunday afternoon.',
              'Nobody here is in a hurry.'
            ],
            [
              'But far out, the sea remembers.',
              'It turns around and starts for home,',
              'and the little city waits to be a secret again.'
            ]
          ],
          questions: [
            {
              q: 'The sea leaves things behind “the way a busy person leaves a messy desk”. What does this comparison suggest?',
              options: [
                'The sea is lazy and does not like doing any work.',
                'People have dropped rubbish all over the beach.',
                'The sea is rough and smashes things on the rocks.',
                'The sea leaves things lying about carelessly.'
              ],
              answer: 3,
              skill: 'language',
              explain: 'A busy person does not tidy up before leaving. The sea leaves shells, weed and pools lying about in the same careless way.'
            },
            {
              q: '“A pool of sky in every rocky hollow.” What does hollow mean here?',
              options: [
                'a small dip in the surface of the rock',
                'an empty and lonely sort of feeling',
                'a hole inside the trunk of an old tree',
                'a deep cave far under the sea'
              ],
              answer: 0,
              skill: 'vocab',
              explain: 'It is a “rocky” hollow that holds a pool of water, so it must be a dip in the rock where water is left behind.'
            },
            {
              q: 'The closed anemones are “small red purses with the money tucked inside”. What does this suggest?',
              options: [
                'Someone has dropped some coins into the rock pool.',
                'The anemones are rare and worth a lot of money.',
                'They are shut tight, keeping something safe inside.',
                'They are opening up wide to catch food from the water.'
              ],
              answer: 2,
              skill: 'language',
              explain: 'The anemones “fold their fingers shut”. Like a closed purse, they are holding something safe inside. There is no real money.'
            },
            {
              q: 'What is happening in the last stanza?',
              options: [
                'The poet decides to keep the rock pool a secret from friends.',
                'The sea forgets about the rock pool and stays far away.',
                'The creatures leave the pool to look for a new home.',
                'The tide is turning, and soon the pool will be underwater.'
              ],
              answer: 3,
              skill: 'inference',
              explain: 'The sea “turns around and starts for home”, so the tide is coming back in. The city will be covered and hidden, a secret again.'
            }
          ]
        },
        {
          type: 'gaps',
          title: 'The Bird Who Loves Blue',
          intro: 'Five sentences have been taken out of this article about bowerbirds. Choose the sentence that fits each gap. There is one sentence you will not need.',
          text: [
            'If you walk through the forests of eastern Australia, you might come across a strange little structure on the ground: two walls of sticks standing side by side, with a narrow path between them. Nearby, there may be a scattering of blue bottle tops, blue pegs and blue drinking straws. [[1]] It is called a bower, and it is built by the male satin bowerbird.',
            'A bower is not a nest. No eggs are ever laid in it, and no chicks are raised there. [[2]] The male spends weeks building it and keeping it tidy, and he is very fussy about colour.',
            'Blue is his favourite by far. He collects blue flowers, blue berries, blue feathers and almost anything blue that people have left behind. He arranges these treasures in front of the bower and keeps moving them about until they look just right. [[3]] Rival males know this, and they sometimes sneak over to steal the best pieces for themselves.',
            'When a female arrives, the male begins his show. He puffs out his feathers, flicks his wings, bounces and makes strange buzzing sounds. [[4]] If she is impressed, however, she will choose him as her mate. Afterwards, she flies off to build a real nest somewhere else, and she raises the chicks completely on her own.',
            'Surprisingly, males are not born with their glossy blue-black feathers. [[5]] Until then, they practise building bowers of their own, which are usually rather messy.'
          ],
          options: [
            { id: 'A', text: 'A bower with plenty of blue is far more likely to catch a female’s eye.' },
            { id: 'B', text: 'Young males are olive-green, like the females, and it takes them several years to change colour.' },
            { id: 'C', text: 'This is not a fairy house or a game left behind by children: it is the work of a bird.' },
            { id: 'D', text: 'The satin bowerbird eats mostly fruit, although it will also catch insects.' },
            { id: 'E', text: 'If she is not impressed, she simply flies away to inspect another bower.' },
            { id: 'F', text: 'Instead, it is a kind of stage, built to impress the females.' }
          ],
          answers: { '1': 'C', '2': 'F', '3': 'A', '4': 'E', '5': 'B' },
          explain: {
            '1': '“This” sums up the sticks and blue objects just described, and the next sentence goes on to name it: “It is called a bower.”',
            '2': 'The sentences before say what a bower is not. “Instead” introduces what it really is.',
            '3': '“Rival males know this” needs something to know: that lots of blue helps a male attract a female, which explains why they steal.',
            '4': 'The next sentence says “If she is impressed, however”. “However” shows it is the opposite of the gap, so the gap must be about her not being impressed.',
            '5': 'The sentence before says males are not born blue-black. The gap explains what they look like instead, and “Until then” after it means until they change colour.'
          }
        },
        {
          type: 'match',
          title: 'Camp Possum Creek',
          theme: 'A Year 4 school camp',
          intro: 'Read the four texts about a school camp, then answer the questions. Each text may be used more than once.',
          texts: [
            {
              label: 'A',
              title: 'Postcard',
              text: 'Dear Gran, Possum Creek is brilliant, apart from the porridge, which could probably be used to glue tiles. Yesterday we did the flying fox. I was the very last in line because my legs had decided they were staying on the platform, thank you very much. Then Ms Tran counted to three and somehow I went. I went again after lunch, just to show my legs who was boss. Tonight is the talent show. I am doing the card trick that works about half the time. Love, Leo'
            },
            {
              label: 'B',
              title: 'Platypus Watch',
              text: 'PLATYPUS WATCH: PLEASE READ. Platypus live in the pool below the footbridge and are most active around dawn and dusk. They are shy animals, and their bills can sense the tiniest movements in the water. To give yourself the best chance of seeing one, stay behind the rope on the bank, keep completely still and quiet, and never throw anything into the water. A splash or a shout will send them straight back to their burrows, and nobody will see anything at all. Camp Manager'
            },
            {
              label: 'C',
              title: 'Year 4 Camp Report',
              text: 'Our Year 4 students returned from Possum Creek last Friday, tired, muddy and very proud of themselves. Over three days they tackled the flying fox, built rafts that mostly floated and sat silently at dawn hoping to spot a platypus (two groups were lucky). Thank you to the six parent helpers who cooked, comforted and counted heads. Finally, the lost property table outside the library holds three left shoes, a sleeping bag and one very sandy retainer. Please collect them by Friday.'
            },
            {
              label: 'D',
              title: 'Letter to the principal',
              text: 'Dear Mr Hollis, I am writing to ask whether next year’s Year 4 camp could be three nights long instead of two. On the first night, lots of us were homesick and hardly slept, so we only really started enjoying ourselves on the second day. Just when everyone had made friends with the camp and the creek, it was time to pack. One more night would mean more time for platypus watching and less time missing home. Please think about it. Yours sincerely, Amira Hassan, 4B'
            }
          ],
          questions: [
            { q: 'Which text tells readers what to do and warns what will happen if they don’t?', answer: 'B',
              explain: 'It lists what to do at the creek, then warns that a splash or a shout will send the platypus back to their burrows.' },
            { q: 'Which writer describes getting past a fear?', answer: 'A',
              explain: 'Leo’s legs “had decided they were staying on the platform”, but he went anyway, and then went again.' },
            { q: 'Which text looks back on the camp as a whole?', answer: 'C',
              explain: 'It was written after everyone came home and sums up all three days. Text D also looks back, but only at the homesick first night, to make a point.' },
            { q: 'Which writer is trying to persuade someone to change a plan?', answer: 'D',
              explain: 'Amira asks Mr Hollis to make next year’s camp three nights instead of two and gives reasons why.' },
            { q: 'Which writer admits that something they are about to do might go wrong?', answer: 'A',
              explain: 'Leo is about to do a card trick that “works about half the time”.' },
            { q: 'Which text asks readers to do something by a certain day?', answer: 'C',
              explain: 'It asks families to collect lost property by Friday. Text B gives instructions too, but not by any day.' }
          ]
        }
      ]
    }
  ];
})();
