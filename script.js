const termsCheckbox = document.getElementById('termsCheckbox');
const openFormLink = document.getElementById('openFormLink');
const formContainer = document.getElementById('formContainer');
const closeButton = document.querySelector('#formContainer .close-button');



openFormLink.addEventListener('click', (event) => {
    event.preventDefault();
  
  if (termsCheckbox.checked) {
    formContainer.style.display = 'flex';
} else {
    
    alert('Please agree to the terms and conditions.');
}
});

closeButton.addEventListener('click', () => {
  formContainer.style.display = 'none';
});




  






