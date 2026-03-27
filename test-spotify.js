const testSpotify = async (playlistId) => {
  try {
    const tokenRes = await fetch("https://open.spotify.com/get_access_token?reason=transport&productType=web_player", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122.0.0.0 Safari/537.36"
      }
    });
    const tokenData = await tokenRes.json();
    console.log("Token:", tokenData.accessToken?.substring(0, 10) + "...");

    const plRes = await fetch(`https://api.spotify.com/v1/playlists/${playlistId}`, {
      headers: {
        Authorization: `Bearer ${tokenData.accessToken}`
      }
    });
    const plData = await plRes.json();
    console.log("Playlist:", plData.name);
    console.log("Tracks:", plData.tracks?.items?.length);
    if (plData.tracks?.items?.length > 0) {
      console.log("First track:", plData.tracks.items[0].track.name, "by", plData.tracks.items[0].track.artists[0].name);
    }
  } catch (err) {
    console.error(err);
  }
};

testSpotify("37i9dQZF1DXcBWIGoYBM5M"); // Today's Top Hits
