// Element properties: mass, melting and boiling points (in the scale asked for), density,
// group block, discovery and electronegativity.
import { celsius, commas, element, fahrenheit, round } from './shared.js';

export function elementFacts(q, lookup) {
  const mass = q.match(/^(?:what is |which is )?(?:the )?(?:atomic mass|atomic weight|mass number) (?:of|for) (?:the )?(?:element )?(.+)$/);
  if (mass) {
    const found = element(mass[1], lookup);
    if (!found?.mass) return;
    return {
      answer: `The atomic mass of ${found.name.toLowerCase()} is **${round(found.mass, 2)} u**.`,
      label: `PubChem · ${found.name}`,
      link: `https://pubchem.ncbi.nlm.nih.gov/element/${found.name}`,
    };
  }

  const thermal = q.match(/^(?:what is |which is )?(?:the )?(melting point|melting temperature|boiling point|boiling temperature) (?:of|for) (?:the )?(?:element )?(.+?)(?: in (fahrenheit|celsius|kelvin|°f|°c))?$/);
  if (thermal) {
    const found = element(thermal[2], lookup);
    const kelvin = thermal[1].startsWith('melting') ? found?.melting : found?.boiling;
    if (!kelvin) return;
    const verb = thermal[1].startsWith('melting') ? 'melts' : 'boils';
    // Answer in the scale the question used, with a second scale for orientation.
    const scale = thermal[3]?.startsWith('f') ? 'fahrenheit' : thermal[3] ?? '';
    const answer = scale === 'fahrenheit'
      ? `${found.name} ${verb} at **${commas(fahrenheit(kelvin))} °F** (${commas(celsius(kelvin))} °C).`
      : scale === 'kelvin'
        ? `${found.name} ${verb} at **${commas(round(kelvin, 1))} K** (${commas(celsius(kelvin))} °C).`
        : `${found.name} ${verb} at **${commas(celsius(kelvin))} °C** (${commas(round(kelvin, 1))} K).`;
    return {
      answer,
      label: `PubChem · ${found.name}`,
      link: `https://pubchem.ncbi.nlm.nih.gov/element/${found.name}`,
    };
  }

  const density = q.match(/^(?:what is |which is )?(?:the )?density (?:of|for) (?:the )?(?:element )?(.+)$/);
  if (density) {
    const found = element(density[1], lookup);
    if (!found?.density) return;
    return {
      answer: `The density of ${found.name.toLowerCase()} is **${round(found.density, 2)} g/cm³**.`,
      label: `PubChem · ${found.name}`,
      link: `https://pubchem.ncbi.nlm.nih.gov/element/${found.name}`,
    };
  }

  const group = q.match(/^(?:what|which) (?:group|block|type of element|kind of element|category) (?:is|does) (?:the element )?(.+?)(?: belong to| in| part of)?$/);
  if (group) {
    const found = element(group[1], lookup);
    if (!found?.block) return;
    return {
      answer: `${found.name} is a **${found.block.toLowerCase()}**${found.state ? `, ${found.state.toLowerCase()} at room temperature` : ''}.`,
      label: `PubChem · ${found.name}`,
      link: `https://pubchem.ncbi.nlm.nih.gov/element/${found.name}`,
    };
  }

  const discovered = q.match(/^when was (?:the element )?(.+?) discovered$/);
  if (discovered) {
    const found = element(discovered[1], lookup);
    if (!found?.discovered) return;
    return {
      answer: /^(?:ancient|prehistoric)$/i.test(found.discovered)
        ? `${found.name} has been known since **${found.discovered.toLowerCase()} times**.`
        : `${found.name} was discovered in **${found.discovered}**.`,
      label: `PubChem · ${found.name}`,
      link: `https://pubchem.ncbi.nlm.nih.gov/element/${found.name}`,
    };
  }

  const state = q.match(/^is (.+?) (?:a|an) (metal|nonmetal|metalloid|liquid|solid|gas)$/);
  if (state) {
    const found = element(state[1], lookup);
    if (!found?.block) return;
    const block = found.block.toLowerCase();
    const asked = state[2];
    const yes = asked === 'metal'
      ? /metal$/.test(block) && !/metalloid|nonmetal/.test(block)
      : asked === 'liquid' || asked === 'solid' || asked === 'gas'
        ? found.state.toLowerCase() === asked
        : block.includes(asked);
    return {
      answer: `${yes ? 'Yes' : 'No'} — ${found.name} is a **${block}**${found.state ? `, ${found.state.toLowerCase()} at room temperature` : ''}.`,
      label: `PubChem · ${found.name}`,
      link: `https://pubchem.ncbi.nlm.nih.gov/element/${found.name}`,
    };
  }

  const electronegativity = q.match(/^(?:what is |which is )?(?:the )?electronegativity (?:of|for) (?:the )?(?:element )?(.+)$/);
  if (electronegativity) {
    const found = element(electronegativity[1], lookup);
    if (!found?.electronegativity) return;
    return {
      answer: `The electronegativity of ${found.name.toLowerCase()} is **${round(found.electronegativity, 2)}** on the Pauling scale.`,
      label: `PubChem · ${found.name}`,
      link: `https://pubchem.ncbi.nlm.nih.gov/element/${found.name}`,
    };
  }
}

/** Synonyms and antonyms of the leading WordNet sense. */
