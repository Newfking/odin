const openFormLink = document.getElementById('openFormLink');
const formContainer = document.getElementById('formContainer');
const closeButton = document.querySelector('#formContainer .close-button');

openFormLink.addEventListener('click', (event) => {
    event.preventDefault();
  formContainer.style.display = 'flex';
});
 
closeButton.addEventListener('click', () => {
  formContainer.style.display = 'none';
});