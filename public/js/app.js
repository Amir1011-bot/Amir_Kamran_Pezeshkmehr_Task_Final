import FollowList from "./followlist.js";
import { HTTPError } from "./apirequest.js";
import User, { Post } from "./user.js";

export default class App {
  constructor() {
    /* Store the currently logged-in user. */
    this._user = null;

    this._onListUsers = this._onListUsers.bind(this);
    this._onLogin = this._onLogin.bind(this);
    this._onNameSubmit = this._onNameSubmit.bind(this);
    this._onAvatarSubmit = this._onAvatarSubmit.bind(this);
    this._onPostSubmit = this._onPostSubmit.bind(this);
    this._onAddFollow = this._onAddFollow.bind(this);
    this._onRemoveFollow = this._onRemoveFollow.bind(this);

    this._loginForm = document.querySelector("#loginForm");
    this._loginForm.listUsers.addEventListener("click", this._onListUsers);
    this._loginForm.addEventListener("submit", this._onLogin);

    this._postForm = document.querySelector("#postForm");
    this._nameForm = document.querySelector("#nameForm");
    this._avatarForm = document.querySelector("#avatarForm");

    this._postForm.addEventListener("submit", this._onPostSubmit);
    this._nameForm.addEventListener("submit", this._onNameSubmit);
    this._avatarForm.addEventListener("submit", this._onAvatarSubmit);

    this._followList = new FollowList(
      document.querySelector("#followContainer"),
      this._onAddFollow,
      this._onRemoveFollow
    );
  }

  /*** Event handlers ***/

  async _onListUsers() {
    try {
      let users = await User.listUsers();
      let usersStr = users.join("\n");
      alert(`List of users:\n\n${usersStr}`);
    } catch (err) {
      this._handleError(err);
    }
  }

  async _onLogin(event) {
    event.preventDefault();
    try {
      this._user = await User.loadOrCreate(this._loginForm.userid.value);
      await this._loadProfile();
    } catch (err) {
      this._handleError(err);
    }
  }

  async _onNameSubmit(event) {
    event.preventDefault();
    try {
      this._user.name = this._nameForm.name.value;
      await this._user.save();
      await this._loadProfile();
    } catch (err) {
      this._handleError(err);
    }
  }

  async _onAvatarSubmit(event) {
    event.preventDefault();
    try {
      this._user.avatarURL = this._avatarForm.avatar.value;
      await this._user.save();
      await this._loadProfile();
    } catch (err) {
      this._handleError(err);
    }
  }

  async _onPostSubmit(event) {
    event.preventDefault();
    try {
      let text = this._postForm.querySelector("#newPost").value;
      await this._user.makePost(text);
      this._postForm.reset();
      await this._loadProfile();
    } catch (err) {
      this._handleError(err);
    }
  }

  async _onAddFollow(id) {
    try {
      await this._user.addFollow(id);
      await this._loadProfile();
    } catch (err) {
      this._handleError(err);
    }
  }

  async _onRemoveFollow(id) {
    try {
      await this._user.deleteFollow(id);
      await this._loadProfile();
    } catch (err) {
      this._handleError(err);
    }
  }

  /*** Helper methods ***/

  /* Add the given Post object to the feed. */
  _displayPost(post) {
    /* Make sure we receive a Post object. */
    if (!(post instanceof Post)) throw new Error("displayPost wasn't passed a Post object");

    let elem = document.querySelector("#templatePost").cloneNode(true);
    elem.id = "";

    let avatar = elem.querySelector(".avatar");
    avatar.src = post.user.avatarURL;
    avatar.alt = `${post.user}'s avatar`;

    elem.querySelector(".name").textContent = post.user;
    elem.querySelector(".userid").textContent = post.user.id;
    elem.querySelector(".time").textContent = post.time.toLocaleString();
    elem.querySelector(".text").textContent = post.text;

    document.querySelector("#feed").append(elem);
  }

  /* Load (or reload) a user's profile. Assumes that this._user has been set to a User instance. */
  async _loadProfile() {
    document.querySelector("#welcome").classList.add("hidden");
    document.querySelector("#main").classList.remove("hidden");
    document.querySelector("#idContainer").textContent = this._user.id;
    /* Reset the feed. */
    document.querySelector("#feed").textContent = "";

    /* Update the avatar, name, and user ID in the new post form */
    this._postForm.querySelector(".avatar").src = this._user.avatarURL;
    this._postForm.querySelector(".name").textContent = this._user;
    this._postForm.querySelector(".userid").textContent = this._user.id;

    this._nameForm.name.value = this._user.name;
    this._avatarForm.avatar.value = this._user.avatarURL;
    this._followList.setList(this._user.following);

    let posts = await this._user.getFeed();
    for (let post of posts) {
      this._displayPost(post);
    }
  }

  _handleError(err) {
    if (err instanceof HTTPError) {
      alert(err.message);
      return;
    }
    throw err;
  }
}
