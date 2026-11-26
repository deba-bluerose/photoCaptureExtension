# photoCaptureExtension

Agenda :
Discuss basic requirements and feasibility - 
A reusable, mobile-friendly photo attachment component that extends standard
Pega Constellation functionality with rectangular blurring and arrow annotations,
without disrupting the existing attachment workflow
Functional requirements
• Capture: Take photographs directly using the mobile device’s camera
• Upload: Select existing photographs from the device
• Blur: Select a rectangular area of a photograph and blur its contents to
obscure sensitive information
• Annotate: Draw arrows on photographs to highlight damage or other relevant
details
• Edit: Reposition or adjust annotations and blur areas before saving
• Undo: Undo the most recent editing action
• Preview: Review the edited photograph before attaching it
• Attach: Save the edited photograph using the existing Pega attachment
mechanism
• Thumbnail: Show the attached images as thumbnails after capturing


Technical requirements
• Compatible with Pega Constellation
• Usable on mobile devices (iOS and Android)
• Touch-friendly interface
• Field level component
• Integrates with the existing attachment field and case data
• Preserves image quality and supports standard image formats
• Implemented as a reusable Constellation DX component
• Minimal customization and maintenance overhead: either is
maintained by the supplier, or cannot break


Pages
-----
Home page
History page
Profile page
Submission page
Edit photo page
Individual history page


Issues
------
- Add 80px in the header for all pages
- Add dx apis with authentication tokens
- Back button should go back to the previous parent screen (right now it only goes back to the previous command)


Home page
- Recent cases
- Start new application background color is going away

Individual history page
- Add arrows to navigate multiple photos (add finger gesture as well)

Submission page
- Camera not working
- Camera is resetting all other photos
- Camera only 1 photo is getting added
- Title is missing

Edit photo page
- Showing go back
- Save the edited photo
- Not working

Profile page
- Revisit the entire page

History page
- Shows 'Claim #1042' in the header

