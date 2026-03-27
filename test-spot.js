import spotifyUrlInfo from 'spotify-url-info';
import fetch from 'node-fetch';

const { getTracks } = spotifyUrlInfo(fetch);

getTracks('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M')
  .then(t => console.log(t.length, t[0].name))
  .catch(e => console.error(e));
